# Engineering Decisions & Architecture Log (`docs/decisions.md`)

Tracks codebase vs `AGENTS.md` / `app.md` discrepancies, architectural tradeoffs, and pending owner decisions.

---

## Phase 0: Audit & Hardening Decisions (2026-12-16)

### 1. Repository Layout During Transition (`invoice_backend/` & `frontend/` vs `backend/` & `web/`)
- **`AGENTS.md` target layout:** `web/`, `app/`, `backend/`, `packages/shared/`, `docs/`.
- **Actual current layout:** Active app code lives in `frontend/` and `invoice_backend/` (`deploy.yml`, Vite proxy `/invoice_backend/api`, and existing Apache `.htaccess` all depend on those paths).
- **Decision:** Keep `frontend/` and `invoice_backend/` running cleanly during Phase 0 so the live web experience suffers zero downtime, while introducing canonical `backend/migrations/`, `backend/bin/`, `backend/src/`, and `backend/tests/` at the repo root and adding `backend/.htaccess` (`Require all denied` / `Deny from all`). Phase 1 will house `/api/v1` domain code cleanly in `backend/` bridged to `invoice_backend/` (and extract `packages/shared/`), and Phase 5/6 will complete the `web/` + `app/` structure.

### 2. Backward-Compatible Migrations (`0001`–`0003`) & MySQL 8 / MariaDB Portability
- **`app.md` / Legacy Code Mismatch:** Previously `invoice_backend/index.php` executed `ALTER TABLE` / `CREATE TABLE` DDL on every HTTP request, `expense_routes.php` ran `CREATE TABLE IF NOT EXISTS` on every request, `update_security_schema.php` used MariaDB-only `ADD COLUMN IF NOT EXISTS` syntax (which fails on MySQL 8.0), and `setup.php` ran unauthenticated over HTTP.
- **Decision:**
  - Replaced HTTP DDL scripts with `backend/migrations/NNNN_*.sql` tracked by `schema_migrations(version, checksum, applied_at)` and executed strictly via CLI (`php backend/bin/migrate.php`).
  - All schema alterations use `INFORMATION_SCHEMA` conditional `PREPARE / EXECUTE` blocks so migrations execute idempotently across both MariaDB (XAMPP / Hostinger) and MySQL 8.0.
  - Separated schema hardening into:
    - `0001_baseline_schema.sql`: Safe `CREATE TABLE IF NOT EXISTS` baseline without `plain_password` on new installs.
    - `0002_phase0_auth_hardening.sql`: Adds `admin_users.must_change_password` and `admin_users.password_updated_at`, creates `auth_rate_limits`, nulls any existing `plain_password` values, and locks any `admin_users` row whose `password_hash` is not a recognized `$2y$`/`$2a$`/`$2b$`/`$argon2*` hash (`must_change_password = 1`, invalid hash marker `!LOCKED_RESET_REQUIRED!`). Safe to run BEFORE deploying new PHP code.
    - `0003_drop_plaintext_columns.sql`: Drops `plain_password` from `admin_users` and `employees` idempotently. **Deploy Order:** Deploy Phase 0 PHP + frontend code BEFORE running `0003` against a live database so already-running legacy code never hits an unknown column error.
  - Retained `employees.username` and `employees.password_hash` columns in Phase 0 (nullable/unused; `GET /me` still selects `username`), while removing employee password-reset endpoints since employees are 100% OTP-only. Column cleanup is deferred until Phase 1/2 after `/me` is migrated to `/api/v1`.

### 3. `.env` Placement Outside Webroot on Shared Hosting
- **Decision:** `invoice_backend/api/db.php` delegates to `App\Config\EnvLoader::load()`, checking `APP_ENV_FILE`, parent/above-webroot paths first (`dirname($repoRoot) . '/crons_invoice.env'`, `dirname($repoRoot) . '/.env'`), then `backend/.env`, and only falls back to `.htaccess`-protected `invoice_backend/.env` or `invoice_backend/api/.env` when shared hosting prevents files above `public_html`. Hardcoded fallback DB credentials (`root`, `harshit_invoice`) and Resend API key fallbacks (`mail_helper.php`) were removed cleanly.

### 4. Password Hashing Algorithm & Mandatory Temp-Password Rotation
- **Decision:** Use `PASSWORD_ARGON2ID` when supported by PHP (`memory_cost = 65536`, `time_cost = 4`, `threads = 1`), falling back cleanly to `PASSWORD_BCRYPT` (`cost = 12`). Legacy plaintext comparison (`$password === $user['password_hash']`) is completely removed.
- When creating an admin or resetting an admin's password in Super Admin Management, the server generates a cryptographically random 16-character temporary password (`random_int`), stores only its Argon2id hash with `must_change_password = 1`, invalidates prior sessions, and returns the temporary password **once**. While `$_SESSION['must_change_password'] == 1`, all admin endpoints except `/check-auth`, `/logout`, `/csrf-token`, and `/admin/change-password` return `403 PASSWORD_CHANGE_REQUIRED`.

### 5. `Permissions-Policy` & Webcam Compatibility Until Phase 2
- **Conflict Notice:** Phase 0 requests `Permissions-Policy: geolocation=(self)`, while `AttendanceFlow.jsx` (pre-Phase 2) still uses the live browser webcam (`react-webcam`) for entry register photos until Phase 2 removes photos.
- **Decision:** Set `Permissions-Policy: geolocation=(self)` in Phase 0 without restricting `camera=()` yet, so existing live check-ins continue working until Phase 2 removes `AttendanceFlow.jsx` camera usage, at which point `camera=()` will be added.

### 6. Rate Limiting & Cookie Auth Security Without Breaking Existing Web Clients
- **Decision:**
  - `RateLimiter` stores per-IP and per-identifier attempts in `auth_rate_limits` (PDO, works across Hostinger Apache prefork workers without requiring Redis/APCu).
  - `/send-login-otp` returns a uniform generic response without leaking whether an email exists, is pending, or is inactive, and omits `emp_id`; `Login.jsx` submits `{ email, otp }` to `/verify-login-otp` (while backend retains optional `emp_id` fallback during transition) and passes `{ email }` to `/resend-email-otp`.
  - CSRF double-submit + session token (`XSRF-TOKEN` non-HttpOnly cookie + `$_SESSION['csrf_token']`, checked against `X-CSRF-Token` header) protects cookie sessions on all state-changing HTTP methods (`POST`, `PUT`, `PATCH`, `DELETE`), while Bearer-token requests (Phase 1 mobile) bypass CSRF checks. `frontend/src/utils/api.js` reads/bootstraps `XSRF-TOKEN` automatically.


---

## Phase 1: Backend v1 Foundation Decisions (2026-12-16)

### 7. Versioned `/api/v1` Coexistence & OpenAPI-First Workflow
- **Decision:** Mounted the standalone `/api/v1` front controller at [index.php](file:///c:/xampp/htdocs/harshit_invoice_website/backend/public/api/v1/index.php) via [api/.htaccess](file:///c:/xampp/htdocs/harshit_invoice_website/backend/public/api/.htaccess) (`RewriteRule ^v1(/.*)?$ v1/index.php [QSA,L]`), keeping legacy `/api/*` active for gradual route-by-route migration (`Login`, `App`, and `Layout` auth routes migrated first).
- **OpenAPI Source of Truth:** [docs/openapi.yaml](file:///c:/xampp/htdocs/harshit_invoice_website/docs/openapi.yaml) defines all v1 routes, `{error:{code,message,fields}}` envelopes, pagination metadata, strict `additionalProperties: false` request bodies, and drives TypeScript interfaces + typed `CronsApiClient` generation into [packages/shared/](file:///c:/xampp/htdocs/harshit_invoice_website/packages/shared/src/index.ts). PHP `Router` + `InputValidator` reject unknown JSON fields with `422 VALIDATION_ERROR`.

### 8. Per-Platform Admin Sessions & Mobile Access+Refresh Tokens
- **Decision:** Replaced the single `admin_users.session_token` column (`0004_phase1_v1_foundation.sql` + `0005_drop_admin_single_session_token.sql`) with `admin_sessions(admin_id, platform)` enforcing at most **1 active `'web'` session and 1 active `'mobile'` session per admin** cleanly.
- Mobile authentication issues 15-minute HMAC-SHA256 Bearer access tokens (`TokenService`, requiring env `AUTH_TOKEN_SECRET` >= 32 chars) bound to `device_sessions.id` plus 60-day opaque refresh tokens stored SHA-256 hashed. Re-presenting an already-rotated refresh token triggers **refresh reuse detection** via `refresh_token_history`, revoking all `device_sessions` for that device immediately and writing an `audit_logs` event (`AUTH_REFRESH_REUSE_DETECTED`). Blocking an employee or admin immediately revokes all active `admin_sessions` and `device_sessions`, causing active 15-minute Bearer tokens to fail instantaneously without waiting for TTL expiry.
- Employee OTP sends are daily-capped per normalized email hash in `Asia/Kolkata` business date (`otp_daily_quota`, configurable via `OTP_MAX_PER_EMAIL_PER_DAY`, default `10`) without leaking account existence.

### 9. Integer-Paise Bridge for Legacy DECIMAL Columns
- **Decision:** V1 DTOs express money exclusively in integer paise (`*_paise`) converted via string parsing (`PaiseConverter`) with zero floating-point multiplication, bridging legacy `DECIMAL(10,2)` columns (`employees.daily_salary`, `expenses.amount`, `invoices.total_amount`) cleanly until Phase 2 migrates payroll storage natively to `BIGINT` paise.


---

## Phase 2: Attendance & Payroll Decisions (2026-12-16)

### 10. Photo-Free Geofence Attendance, Cross-Midnight Shifts & Nightly Cron (`00:10 IST`)
- **Decision:** Replaced client webcam photo check-in (`AttendanceFlow.jsx`) with server-evaluated GPS check-in/check-out via `POST /api/v1/me/attendance/check-in` & `/check-out` (`AttendanceService` + `GeofenceService`). Client sends `{site_id, lat, lng, accuracy_m, is_mock, captured_at, client_uuid, device_id}` — the server never trusts client-computed distance.
- **Rules enforced server-side:**
  - GPS accuracy > `50m` rejects with `422 LOW_GPS_ACCURACY` unless the client escalates with `request_approval: true` (after ~20s retry), which routes the shift to `PENDING_REVIEW`.
  - `is_mock: true` ALWAYS flags `MOCK_LOCATION` and routes to `PENDING_REVIEW` (unpaid until admin decision).
  - Sites with `location_status = UNVERIFIED` allow check-in (`geofence_skipped = 1`) and attach `UNVERIFIED_SITE_GEOFENCE_SKIPPED` for admin visibility. Verified sites enforce `distance <= site.geofence_radius` (default `150m`).
  - First mobile OTP login (or first check-in) binds `employees.bound_device_id`; switching devices sets `pending_device_id` and rejects with `422 DEVICE_MISMATCH` unless `request_approval: true` or approved by admin (`/v1/admin/employees/{id}/approve-device` or `approve_device: true` on review).
  - `attendance_date` derives from the check-in instant in `Asia/Kolkata`, while `working_minutes` is computed from server UTC timestamps on check-out so cross-midnight shifts (e.g. `23:50 IST` check-in to `00:10 IST` check-out) record `working_minutes = 20` on the check-in date.
  - CLI job [backend/bin/close-open-attendance.php](file:///c:/xampp/htdocs/harshit_invoice_website/backend/bin/close-open-attendance.php) (intended for Hostinger cron at `00:10 IST`) transitions prior-day `OPEN` and legacy `WORKING` records to `PENDING_REVIEW` (`MISSED_CHECKOUT`) and audit-logs each transition.

### 11. Authoritative Integer-Paise Payroll Engine & Immutable Month Locks
- **Decision:** All salary math lives exclusively in [PayrollService.php](file:///c:/xampp/htdocs/harshit_invoice_website/backend/src/Services/PayrollService.php) using the immutable [Money.php](file:///c:/xampp/htdocs/harshit_invoice_website/backend/src/Money/Money.php) value object (`int` paise, integer half-up rounding via `intdiv(abs($paise) * $bp + 5000, 10000)`). All client salary math (`holidays2026.js` additions in React) has been deleted; `web/` renders server paise values via `formatINR`.
- **Period Locking:** `POST /v1/payroll/periods/{year_month}/lock` blocks if any `PENDING_REVIEW` exists in that month, freezes per-employee snapshots + `rule_version` into `payroll_run_lines`, and rejects subsequent attendance edits, salary history inserts, and adjustments for that month with `409 PAYROLL_PERIOD_LOCKED`. Unlocking is restricted by `PayrollPolicy::unlockPeriod` exclusively to Super Admins (`is_super_admin = 1`) with mandatory audit reason.
- **Reimbursements Isolation:** Approved expenses (`expenses.status = 'APPROVED'`) are summed in `approved_reimbursements_paise` per employee per month and displayed on a strictly separate line — NEVER merged into `gross_salary_paise` or `net_salary_paise`.
- **Holidays Seeding:** Seeded `745` state holiday rows for `2026` from the legacy map into `backend/migrations/0007_seed_holidays_2026.sql`. Zero `2027` dates were invented; `HolidayService` emits a dashboard alert from `Dec 1` onward whenever next year's holidays are empty, paired with CSV bulk import (`POST /v1/holidays/import-csv`).

### 12. 3-Month Payroll Parity Harness Differences (OLD JS+PHP vs NEW `PayrollService`)
Executed via [run_parity_check.mjs](file:///c:/xampp/htdocs/harshit_invoice_website/backend/tests/parity/run_parity_check.mjs) over exported `2026-08` through `2026-10` multi-state sample data:
1. **`WORKING` Unclosed Records No Longer Paid (`-₹600.00` in 2026-08 diff):** Legacy `attendance_routes.php` paid full daily salary for unclosed `WORKING` shifts; Phase 2 marks unclosed/stale shifts as `WORKING_UNPAID` / `PENDING_REVIEW` (₹0 until admin review).
2. **Eliminated Holiday + Attendance Double-Pay (`-₹600.00` in 2026-08 diff):** Old JS `AttendanceReport.jsx` / `EmployeeDashboard.jsx` looped all non-Sunday dates in `holidays2026[state]` and added `holDays * daily_salary` on top of DB salary even if an attendance row (`PRESENT` / `ABSENT`) already existed on that date (e.g. working on `2026-08-15` Independence Day Saturday yielded `2x` day pay). New `PayrollService` evaluates each day strictly once (`attendance status` -> non-Sunday `HOLIDAY` -> `WEEKLY_OFF` -> `ABSENT`).
3. **Mid-Month Salary Raise Does Not Rewrite Past Days (`-₹200.00` in 2026-08, `-₹100.00` in 2026-09):** Legacy schema kept only a single `employees.daily_salary` column, so a raise on `2026-09-16` (`₹500 -> ₹600`) silently inflated `2026-08` and `2026-09-02`. New `PayrollService` queries effective-dated `employee_salary_history` per calendar day `D`.
4. **Calendar Boundaries (`joined_on` / `exited_on` & Missing `2027` Year Filter):** Old JS added holidays even before `joined_on` or in non-2026 years (because `holidays2026.js` keyed by `MM-DD` without year). New `PayrollService` clamps iteration cleanly to `[max(month_start, joined_on), min(month_end, exited_on, today_ist)]` and keys `holidays` by full `YYYY-MM-DD`.
5. **State Resolution Fixed:** Legacy admin vs employee endpoints inconsistently resolved state (`e.city` vs `t.state` vs `s.city` vs `s.state`). Phase 2 normalizes `employees.holiday_state_code` cleanly per employee (backfilled from `COALESCE(NULLIF(state,''), NULLIF(city,''))`).

### 13. OWNER DECISION NEEDED (Preserved Legacy Defaults Pending Sign-Off)
- **[OWNER DECISION NEEDED — Half-Day Pay Rule]:** Legacy code paid a flat **₹300** (`HALF_DAY` -> `FLAT_PAISE = 30000`) regardless of an employee's daily salary (meaning a ₹900/day engineer and a ₹400/day engineer both receive ₹300 for half-day). `PayrollService` preserves `FLAT_PAISE = 30000` as the seeded default and provides an admin-configurable toggle in `payroll_settings` to switch to proportional **`FACTOR_BP = 5000` (50% of effective daily rate, rounded half-up)**. Confirm whether to keep flat ₹300 or switch default to 50% (`FACTOR_BP`).
- **[OWNER DECISION NEEDED — Sunday / Weekly Off & Public Holiday Pay]:** Preserved legacy behavior where **Sundays (`weekly_off_paid = false`) are unpaid** unless worked (`PRESENT`/`HALF_DAY`), and **non-Sunday state holidays (`holiday_paid = true`) are paid** at daily rate even with no check-in (while holidays landing on Sunday follow the Sunday rule and are not paid). Confirm if Sundays should remain unpaid or become paid weekly offs (`weekly_off_paid = true`).
- **[OWNER DECISION NEEDED — Minimum Shift Hours for Clean Check-Out]:** Legacy `/attendance/check-out` marked any completed check-out as `PRESENT` regardless of duration (so short shifts like 20 minutes cross-midnight `23:50 -> 00:10` become `PRESENT`). `AttendanceService` preserves that clean-checkout rule today. Confirm whether shifts under e.g. 4 hours (`240 min`) should automatically resolve to `HALF_DAY` or `PENDING_REVIEW` on check-out.


---

## Phase 3: Sites, Claiming, Teams & Bulk Assign Decisions (2026-12-16)

### 14. Race-Safe Claiming (`released_at` + Generated `active_site_key`)
- **Decision:** Replaced hard `DELETE FROM employee_sites` on unassign and static `UNIQUE(employee_id, site_id)` (`0001_baseline_schema.sql`) in [0008_phase3_sites_teams.sql](file:///c:/xampp/htdocs/harshit_invoice_website/backend/migrations/0008_phase3_sites_teams.sql) with:
  - Nullable `released_at DATETIME NULL` retaining full historical claim/release audit trail;
  - Generated stored column `active_site_key INT GENERATED ALWAYS AS (IF(released_at IS NULL, site_id, NULL)) STORED` (and equivalent SQLite `VIRTUAL` column in tests) with `UNIQUE KEY uniq_active_site_key (active_site_key)`.
- Because SQL treats `NULL != NULL` inside `UNIQUE` indexes across both MariaDB/MySQL and SQLite, at most one active claimant can ever hold a `site_id`, enforced strictly by the storage engine with zero TOCTOU race windows. Concurrent losers receive `409 SITE_ALREADY_CLAIMED` containing the winning claimant's name.

### 15. `max_active_sites_per_employee` Scope vs Admin Bulk Assignment
- **Decision:** Configured `max_active_sites_per_employee` in `app_settings` (seeded `'0'` = unlimited) as the engineer self-picking quota (`POST /v1/me/sites/{id}/claim`). Admin bulk assignment (`POST /v1/admin/sites/bulk-assign`) intentionally bypasses self-pick limits so operational administrators can reassign 1,000+ sites cleanly without quota surprises.
- **Deadlock Prevention:** `SiteService::bulkAssign()` resolves and deduplicates target site IDs, sorts them ascending (`sort($ids, SORT_NUMERIC)`), splits into chunks `<= 200`, and locks `sites` + active `employee_sites` rows `ORDER BY site_id ASC FOR UPDATE` inside one transaction per chunk.

### 16. Teams Reserved Pool Semantics (`sites.team_id`)
- **Decision:** Extended `teams` (`lead_employee_id`, `member_count`, `site_count`, `present_today`) while preserving legacy nullable `site_id` / `state` columns. Setting `sites.team_id` reserves the site pool for members of that team: outsiders see the site under their `Locked` tab and are blocked by `403 SITE_TEAM_RESTRICTED` on self-pick, while bulk-assigning targeting `target_type: 'team'` reserves/reassigns site pools cleanly.


---

## Phase 4: Locations, Tracking & Routing Decisions (2026-12-16)

### 17. Why We Do NOT Implement Road-Graph Dijkstra
- **Decision:** Routing uses `RoutingProvider` strategies (`OpenRouteServiceProvider` -> `OsrmProvider` -> `HaversineFallbackProvider`) behind `GET /v1/routing/route` rather than building an in-app Dijkstra shortest-path solver.
- **Reason:** Executing true road routing requires ingesting, indexing, and holding the full OpenStreetMap road topology graph (millions of edges across India, turn restrictions, one-way rules, and speed profiles) — infeasible in PHP on Hostinger shared hosting without long-running workers or gigabytes of RAM. External engines (OpenRouteService and OSRM) already run Contraction Hierarchies / ALT / Dijkstra-family algorithms on maintained OSM graphs; keeping `RoutingProvider` server-side preserves strict API-key secrecy, 24h rounded coordinate caching, per-user rate limiting, and deterministic `HaversineFallbackProvider` resilience when upstream APIs fail.

### 18. Map Tiles Configuration (`MAP_TILE_URL`) & Usage Terms
- **Decision:** Client map tile endpoints and attribution are NOT hardcoded in frontend or mobile bundles. Instead, `MAP_TILE_URL` and `MAP_TILE_ATTRIBUTION` live in server `.env` and are exposed dynamically through `GET /v1/app/config`.
- **Production Warning:** Do **NOT** use the public OSM raster tile server (`tile.openstreetmap.org`) in production (OpenStreetMap Foundation Tile Usage Policy prohibits bulk/app usage and may block referrers without warning). Before going live with commercial/fleet traffic, the owner must configure a commercial or compliant vector/raster tile provider (e.g., OpenFreeMap, Protomaps self-hosted PMTiles, MapTiler, Stadia Maps, or Jawg) and **verify the free-tier limits, attribution requirements, and SLA terms** of the chosen provider.

### 19. Open-Shift Telemetry Privacy, Nominatim Policy & Audit Hygiene
- **Tracking Boundary:** `POST /v1/me/location/batch` only accepts telemetry when the employee currently holds an `attendance` row with `status = 'OPEN'` and rejects timestamps falling outside the active shift window (`422 LOCATION_OUTSIDE_SHIFT`), dropping low-precision (`> 100 m`) fixes cleanly.
- **Map Read Efficiency & Trail Simplification:** Live telemetry upserts `employee_last_location` (monotonic by `captured_at`) so `GET /v1/admin/locations/live` reads one compact table with weak/strong `ETag` change detection (`> 10 min` marks `STALE`), while `GET /v1/admin/employees/{id}/trail` simplifies shift breadcrumbs using iterative Ramer-Douglas-Peucker (`epsilon = 10.0 m`) and writes a mandatory `LOCATION_TRAIL_VIEWED` row in `audit_logs` on every view without logging raw GPS coordinates.
- **Nominatim Policy & Geocoding Trust Boundary:** `GeocodingService` sends an explicit `User-Agent`, enforces `<= 1 req/s` across queued/synchronous lookups, progressively strips noisy Indian address clauses (unit/ward/floor tokens -> locality tail -> district -> state centroid), caches responses in `geocode_cache`, and always retains `location_status = 'UNVERIFIED'` until an admin drags a pin, bulk-verifies valid pins, or confirms the earliest employee check-in coordinates (`use_first_checkin: true`).



---

## Phase 5: Web UI & Dashboard Decisions (2026-12-16)

### 20. Dashboard Overview Endpoint & Export Service Reuse
- **Decision:** Added `GET /api/v1/admin/dashboard/overview` (`DashboardController` -> `DashboardService` -> `DashboardRepository`, gated by `DashboardPolicy::overview`) plus `GET /api/v1/payroll/export` (`csv`/`xlsx`) and `GET /api/v1/employees/{id}/payslip.pdf` (`PayrollExportService`) reusing existing `phpoffice/phpspreadsheet` and `dompdf/dompdf` libraries.
- **Reason:** Keeping payroll aggregation and document formatting server-side ensures 100% parity with `PayrollService`, avoids duplicating salary formulas in React, and delivers single-screen dashboard loading (`1366x768`) with 60-second visibility-paused polling (`useTabVisible`).
- **Route Consolidation:** Replaced legacy `AttendanceReport.jsx` and `AdminAttendanceList.jsx` monoliths with modular `LocationsPage` (`/admin/locations`), `AttendancePage` (`/admin/attendance`), and `PayrollPage` (`/admin/payroll`), keeping `<Navigate replace />` redirects from legacy bookmarks (`/admin/attendance-report`, `/admin/attendance-list`).

### 21. Employee Expense Upload Removal & `expenses.bill_number` (`0010`)
- **Decision:** Added `expenses.bill_number VARCHAR(64) NULL` in [0010_phase5_expenses_bill_number.sql](file:///c:/xampp/htdocs/harshit_invoice_website/backend/migrations/0010_phase5_expenses_bill_number.sql), uninstalled `react-webcam`, removed `receipt_photo` / `FileReader` / `<input type="file">` from `EmployeeExpenses.jsx`, and migrated both `EmployeeExpenses.jsx` and `AdminExpenses.jsx` to `react-hook-form` + `@crons/shared` (`CreateExpenseSchema`, `ExpenseCategories`, `paiseFromRupeesString`, `formatINR`) + TanStack Query.
- **Reason:** Satisfies the owner's photo-free field portal requirement cleanly without breaking historical legacy database columns (`receipt_photo` remains untouched and nullable).

### 22. Monorepo `frontend/` Path Alignment (Completed in Phase R)
- **Decision:** Temporarily kept `frontend/` during Phase 5 to minimize deploy churn; consolidated cleanly into `web/`, `app/`, ONE `backend/` (`backend/public/` -> server `public_html/invoice_backend/`), `packages/shared/`, and `docs/` in Phase R (Decision #26 below).

### 26. Phase R Monorepo & Rule Consolidation (`web/`, `backend/public/`, `AGENTS.md`)
- **Decision:** Renamed `frontend/` -> `web/` (`git mv`), merged `invoice_backend/` into `backend/` (`composer.*` at `backend/` root with fixed PSR-4 `App\\` -> `src/`, HTTP webroot entrypoints inside `backend/public/`), added root `.htaccess` + `web/public/.htaccess` rewrite (`^api/v1(/.*)?$` -> `invoice_backend/api/v1/index.php`), enabled root npm workspaces (`web`, `app`, `packages/*`) pinned to `react@19.3.0`, moved `app.md` & `theme.md` into `docs/`, and consolidated `AGENTS.md` as the sole canonical rule file.
- **Deploy Continuity:** `.github/workflows/deploy.yml` continues preserving server URLs (`/invoice_backend/uploads/...`, `/invoice_backend/api/*`) by mapping `backend/public/` -> `public_html/invoice_backend/` while placing `backend/src`, `backend/migrations`, `backend/bin` outside `public_html/` cleanly.


---

## Phase 6: Expo Android Application Decisions (2026-12-16)

### 23. Foreground-Service Shift Tracking Without `ACCESS_BACKGROUND_LOCATION`
- **Decision:** Configured `expo-location` with `isAndroidForegroundServiceEnabled: true` and `isAndroidBackgroundLocationEnabled: false` ([app.config.ts](file:///c:/xampp/htdocs/harshit_invoice_website/app/app.config.ts)) and explicitly stripped `ACCESS_BACKGROUND_LOCATION`, `CAMERA`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, and `READ_MEDIA_AUDIO` via `tools:node="remove"` in [withAndroidHygiene.js](file:///c:/xampp/htdocs/harshit_invoice_website/app/plugins/withAndroidHygiene.js).
- **Reason:** Verified in `expo-location`'s native `LocationModule.kt` (`shouldUseForegroundService = options.foregroundService != null` does NOT require `ACCESS_BACKGROUND_LOCATION`) that starting tracking with a user-visible persistent foreground notification satisfies Android 14+ `FOREGROUND_SERVICE_LOCATION` rules while minimizing Play Store sensitive-permission exposure. A prominent in-app [LocationConsentModal.tsx](file:///c:/xampp/htdocs/harshit_invoice_website/app/src/components/LocationConsentModal.tsx) is displayed prior to requesting foreground location, and tracking auto-terminates on Check-Out or after 14 hours.

### 24. Server-Driven Map Tile Visualization via `react-native-webview` Canvas
- **Decision:** Implemented [SiteRouteMap.tsx](file:///c:/xampp/htdocs/harshit_invoice_website/app/src/components/SiteRouteMap.tsx) using `react-native-webview` rendering server `/v1/routing/route` polylines and geofence bounds over optional server-provided `MAP_TILE_URL` (from `/v1/app/config`) or an offline-ready vector grid canvas.
- **Reason:** Keeps Google/ORS/Mapbox SDK secrets completely out of the Android manifest and bundle, requires zero paid native map SDK keys at compile time, and maintains consistent non-OSM tile governance across Web and Android.

### 25. Scoped SQLite Offline Outbox & SecureStore Token Storage
- **Decision:** Stored OTP Bearer access tokens (15m), rotating refresh tokens (60d), and bound `device_id` exclusively in Android Keystore-backed `expo-secure-store` ([secureTokens.ts](file:///c:/xampp/htdocs/harshit_invoice_website/app/src/storage/secureTokens.ts)), and scoped [database.ts](file:///c:/xampp/htdocs/harshit_invoice_website/app/src/storage/database.ts) SQLite mutations strictly to `CHECK_IN`, `CHECK_OUT`, `LOCATION_BATCH`, and `EXPENSE_CREATE` with `client_uuid`, `captured_at`, `Idempotency-Key`, and exponential backoff (`outboxSync.ts`). Profile, sites, routes, and salary reports are cached read-only.

### 26. PHPStan Level 8 Baseline Scope (`PDO::inTransaction()` Purity Limitation)
- **Decision:** Enabled PHPStan Level 8 ([phpstan.neon](file:///c:/xampp/htdocs/harshit_invoice_website/backend/phpstan.neon)) across `backend/src`, `backend/bin`, and `backend/tests`, resolving all type/nullability/shape findings directly in code and baselining strictly the 16 `booleanAnd.rightAlwaysFalse` notices in [phpstan-baseline.neon](file:///c:/xampp/htdocs/harshit_invoice_website/backend/phpstan-baseline.neon).
- **Reason:** PHPStan marks `PDO::inTransaction()` as side-effect-free pure state: after `$startedTx = !$this->pdo->inTransaction()`, `if ($startedTx) { $this->pdo->beginTransaction(); }` followed by `if ($startedTx && $this->pdo->inTransaction()) { $this->pdo->rollBack(); }` causes PHPStan to assume `inTransaction()` is still `false` in `catch` blocks. Preserving the explicit `inTransaction()` guard prevents PDO rollback exceptions when an implicit DDL commit or nested transaction closes early, with zero runtime behavior change.
