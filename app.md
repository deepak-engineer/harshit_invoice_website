# Crons Invoice & Workforce Management Portal (`app.md`)

Complete technical and functional summary of the **Crons Invoice & Field Operations Website** (`harshit_invoice_website`), covering frontend UI/UX, role-based portals, business logic, REST APIs, database schema, `.htaccess` routing, and CI/CD deployment.

---

## 1. System Overview & Tech Stack

**Crons Invoice** is a full-stack web platform combining **service billing/invoicing**, **field employee attendance & payroll**, **site/branch management**, **reimbursement tracking**, and **security equipment surveys** for **Admin**, **Super Admin**, and **Field Employee** users.

### Frontend Stack (`frontend/package.json`)
- **Core:** React `19.2.8` + Vite `8.3.3` (`@vitejs/plugin-react`)
- **Design System:** `@astryxdesign/core` `0.7.17` + `@astryxdesign/theme-neutral` `0.7.17` + `@stylexjs/stylex` `0.19.2`
- **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss` `4.3.3`) + custom architectural utilities (`.bg-arch-grid`, `.bg-arch-dots`, `.shadow-card`, `.shadow-card-hover`)
- **Routing & HTTP:** `react-router-dom` `7.18.4`, `axios` `1.21.0` (`withCredentials: true`, baseURL `/invoice_backend/api`)
- **Utilities & Media:** `lucide-react` `1.46.0`, `react-hot-toast` `2.6.0`, `react-datepicker` `9.1.0`, `react-webcam` `7.2.0`, `date-fns` `4.4.0`
- **Linting:** `oxlint` `1.81.0`

### Backend & Services (`invoice_backend/`)
- **Runtime:** PHP `>=8.0` (CI runs PHP `8.2`) with PDO (`mysql`, `utf8mb4`) and PHP Session cookie auth
- **Document Exports (`composer.json`):** `dompdf/dompdf` `^3.1` (PDF invoices), `phpoffice/phpspreadsheet` `^1.29` (Excel `.xlsx` invoices), `phpmailer/phpmailer` `^7.1`
- **Transactional Emails:** Resend HTTP API via shared helper [mail_helper.php](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/api/mail_helper.php) for branded Crons HTML login/resend/onboarding OTP emails (`reply_to: contact@crons.online`)
- **Geocoding:** OpenStreetMap Nominatim lookup when employees pick sites without coordinates (`invoice_backend/api/attendance_routes.php`)

---

## 2. Design System, Branding & Theme Architecture

Implemented across [index.html](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/index.html), [index.css](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/index.css), [ThemeProvider.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/context/ThemeProvider.jsx), and [AstryxUI.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/components/ui/AstryxUI.jsx):

- **CSS Cascade Order (`index.css`):** `@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;` — prevents `@astryxdesign/core/reset.css` from overriding Tailwind utilities while preserving Crons semantic brand colors (`--color-primary: #3E0F8D`, `--color-secondary: #9564DD`, `--color-accent: #E4DA72`).
- **Typography:**
  - `font-sans`: `'Inter'` (UI controls, tables, forms)
  - `font-display`: `'Plus Jakarta Sans'` (page headings, KPI numbers, cards)
  - `font-mono`: `'JetBrains Mono'` (eyebrows `01 //`, timestamps, branch/invoice codes, badges)
- **Light & Dark Mode Contrast:**
  - Persisted via `localStorage('theme')` with anti-FOUC inline `<script>` in `index.html`, syncing `.dark` + `data-theme` on `<html>` and `<Theme theme={neutralTheme} mode={theme}>`.
  - Light canvas `#FAFAFA` with black Astryx primary buttons (`#000000`, `#ffffff` text); dark obsidian canvas `#09090B` (`#121216` cards) with charcoal primary buttons (`#18181B`, subtle white border `rgba(255,255,255,0.28)`).
- **Custom Visual Components:**
  - [CronsLogo.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/components/CronsLogo.jsx): Vector emblem + wordmark + tagline with SVG `<mask>` cutout around the rising yellow arrow (`maskContentUnits="userSpaceOnUse"`), supporting `mode="auto" | "light" | "dark"`.
  - [ShootingStars.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/components/ShootingStars.jsx): 14 white glowing shooting stars moving diagonally from top-left to bottom-right (`rotate(45deg)` outer wrapper + `translate3d` keyframe) paired with 16 twinkling stars (`AMBIENT_TWINKLES`).
  - **Astryx Shared UI (`AstryxUI.jsx`):** Standardized `PageHeader`, `AppCard`, `StatCard`, `StatusBadge`, `AppModal` (`Dialog` + `Layout`), `LoadingView`, and `EmptyView`.
  - **Responsive Full-Width Shell ([Layout.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/components/Layout.jsx)):** Desktop `w-64` sidebar + mobile slide-down menu drawer + full-width `<main>` workspace (`w-full min-w-0`) over `.bg-arch-grid`, with dark/light toggle and logout action.

---

## 3. Authentication & Security Model

Implemented in [Login.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/Login.jsx), [App.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/App.jsx), [auth.php](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/api/auth.php), and [index.php](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/api/index.php):

1. **Forced-Dark Login Screen (`/login`):**
   - Renders inside `<Theme theme={neutralTheme} mode="dark">` over obsidian `#09090B`, `.bg-arch-grid`, radial violet ambient glows, and `<ShootingStars variant="white-mini" />`.
   - Role selector (`SegmentedControl`) switches between **EMPLOYEE** and **ADMIN**.
2. **Employee Passwordless Email OTP Flow:**
   - Enters registered work email -> `POST /send-login-otp` checks `employees.status === 'ACTIVE'` and `is_active`, generates a 6-digit OTP hashed with `password_hash` (`expires_at` +10 min in `email_verifications`), and sends HTML email via Resend.
   - `POST /verify-login-otp` validates up to 5 attempts and expiry, marks `email_verified = 1`, and establishes `$_SESSION['role'] = 'employee'`.
   - `POST /resend-email-otp` enforces a 60-second cooldown before issuing a fresh OTP.
3. **Admin / Super Admin Flow & Single-Device Enforcement:**
   - `POST /login` verifies username + password (`password_verify`, auto-upgrading legacy plaintext hashes on match).
   - Generates a random `session_token` (`bin2hex(random_bytes(32))`), stores it in both `admin_users.session_token` and `$_SESSION['session_token']`. Every `checkAdminAuth()` call verifies the token matches DB — logging in from another device invalidates the older session (`401`).
4. **Role-Guarded Routing (`RoleProtectedRoute`):**
   - Calls `GET /check-auth` to verify session cookie, sets `localStorage('is_super_admin')`, redirects unauthenticated users to `/login`, and prevents cross-role route access (`admin` <-> `employee`).
   - Session cookies use `httponly: true`, `samesite: 'Lax'`, `path: '/'`, and dynamic `secure` based on `HTTPS` / `X-Forwarded-Proto`.

---

## 4. Complete Feature Breakdown by Role & Route

### A. Admin Portal (`/admin/*`)

| Route | Component | Core Features & Capabilities |
| --- | --- | --- |
| `/admin/dashboard` | [AdminDashboard.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/AdminDashboard.jsx) | **Executive Command Center:** 4 live KPI cards (Active Workforce + present % bar, Checked In Today + working shift % bar, Total Billed ₹ + pending bills count, Pending Reimbursements ₹ + panel-fault alert badge); auto-refresh every 60s + manual Refresh; **Live Attendance Today** table with `All / Working / Done` filter, search, employee initials avatars, check-in/out times, live shift duration, and status badges; **Site & Survey Health** + **Quick Workspace Actions**; **Recent Invoices** & **Pending Expense Requests** feeds. |
| `/admin/attendance-list` | [AdminAttendanceList.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/AdminAttendanceList.jsx) | Daily attendance register by date (`?date=YYYY-MM-DD`), state dropdown filter, debounced search by employee name/code, check-in/out timestamps, geofence distance display, **CSV export**, and single-record deletion. |
| `/admin/attendance-report` | [AttendanceReport.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/AttendanceReport.jsx) | Monthly calendar matrix + per-employee payroll summary; state selector overlays official 2026 holiday calendar ([holidays2026.js](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/utils/holidays2026.js)) excluding Sundays and adding `holiday_days * daily_salary` to payouts (`PRESENT`/`WORKING` = `daily_salary`, `HALF_DAY` = flat `₹300`); click calendar badges or "+ Add Record" to manually override status (`PRESENT`, `WORKING`, `HALF_DAY`, `ABSENT`, `REJECTED`) or delete entries. |
| `/admin/employees` | [EmployeeManagement.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/EmployeeManagement.jsx) + [PhotoUploadModal.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/PhotoUploadModal.jsx) | Employee directory with search, pagination (10/page), Select-All / Bulk Delete; Create/Edit employee with **inline Admin OTP email verification** (`/admin/send-new-employee-otp`, `/admin/verify-new-employee-otp`) and profile photo upload; Approve pending employees with daily salary + site assignment; per-employee **Monthly Salary Report** modal with state holiday override; Super Admin block/unblock (`Switch`) and password reset (`superadmin/employees/:id/toggle`, `/password`). |
| `/admin/sites` | [SiteManagement.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/SiteManagement.jsx) | Branch/ATM site registry with operational tabs (`All`, `None`, `N/A`, `Panel Faulty`), state filter (`holidays2026` states), search by branch name/code/hex ID, inline operational status dropdown, **Select All & Bulk Delete**, single site CRUD, and **Bulk Add (Paste)** parser supporting tab-separated Excel columns (both 2–4 col and 7+ col ATM sheet formats). |
| `/admin/expenses` | [AdminExpenses.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/AdminExpenses.jsx) | Employee reimbursement review console with search, all-India states filter, filtered `₹` total summary pill, one-click `Approve` / `Reject` actions, detailed review modal, lightbox receipt photo viewer (`/invoice_backend/uploads/expenses/...`), and delete (with receipt file cleanup). |
| `/admin/security-requirements` | [SecurityFormsList.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/SecurityFormsList.jsx) | Branch security checklist directory shared between Admin and Employee portals, searchable by branch code with UUID prefix IDs, direct PDF print shortcut (`?print=true`), edit, and delete. |
| `/admin/security-requirements/new` & `/:id/edit` | [SecurityFormEdit.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/SecurityFormEdit.jsx) | 3-column physical branch equipment survey covering **8 fixed zones** (`Branch Outside`, `ATM Inside`, `Branch Lobby`, `Vault Room`, `Gold Loan`, `Cash Counter`, `BM Cabin`, `Server Room`) + dynamic **Requirements** and **New Installation** lists; per-section `Available / Not Available (N/A) / Merged` rules; custom master equipment creation (`POST /security-equipment`); auto-focus next quantity box helper (`handleQtyInputAndNext`); live grouped summary totals; and **2-page Print/PDF sheet** (`#printable-security-form`). |
| `/admin/invoices` | [Dashboard.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/Dashboard.jsx) | Service invoice ledger with `All / Pending / Ongoing / Completed` filter (`SegmentedControl`), search (Invoice No, Client, Site ID), inline status updates (`PUT /invoices/:id/status`), **PDF** and **Excel** exports, edit/delete actions, and **Paste Excel** importer (parses tab-separated multi-row clipboard data directly into a pre-filled `localStorage` invoice draft). |
| `/admin/invoice/new` & `/:id/edit` | [InvoiceForm.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/InvoiceForm.jsx) + [SignatureUploader.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/components/SignatureUploader.jsx) | Full bill editor with auto-generated financial-year invoice number (`YYYY-YYYY-<12-hex>`), global vendor bank/PAN sync (`/vendors`), bill-to client details, multi-row line items (`Project/Site Details`, `Client Project`, `Site ID`, `Location`, `Description`, `Qty`, `Rate`), automatic Indian Number-to-Words converter (**Crore / Lakh / Thousand / Paise**), **50-step Undo/Redo history**, HTTP-safe ID generator (`createItemId()`), `localStorage` draft recovery (`safeParseDraft`), editable T&C list, drag-and-drop vendor signature uploader (<=2MB PNG/JPG), and PDF/Excel download triggers. |
| `/admin/manage-admins` | [AdminManagement.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/admin/AdminManagement.jsx) | **Super Admin only** navigation item: lists admins (`SUPER ADMIN` / `STANDARD ADMIN`), creates new admin accounts, resets passwords, displays plaintext reference password for super admin convenience, and toggles `ACTIVE` / `BLOCKED` status (self-toggle protected). |
| `/admin/settings` | [VendorSettings.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/VendorSettings.jsx) | **Super Admin guarded:** updates own admin username/password (`POST /admin/update-credentials`) and configures default company details, PAN, bank account/IFSC, and default authorized signature (`POST /vendors`). |

### B. Employee Portal (`/employee/*`)

| Route | Component | Core Features & Capabilities |
| --- | --- | --- |
| `/employee/dashboard` | [EmployeeDashboard.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/employee/EmployeeDashboard.jsx) | Displays KPI tiles (`Today's Status`, `Daily Salary ₹`, `Check In Time`); **Your Picked Sites** with `Un-pick` and **Report Status** (`None`, `N/A`, `Panel Faulty`); **Available Sites** directory with search + state filter (shows "Picked by you" / "Picked by &lt;name&gt;" lock to prevent double-picking); and **My Salary Report** modal calculating month-by-month Present, Half-Day (`₹300`), State Holidays (`holidays2026` non-Sunday), Absent, and net payout. |
| `/employee/attendance` | [AttendanceFlow.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/employee/AttendanceFlow.jsx) | Daily check-in / check-out station: auto-selects site if employee has 1 picked site (otherwise dropdown), opens live **Camera Modal** (`react-webcam` with front/back flip + retake) requiring an **Entry Register Photo** for `CHECK IN`, saves base64 photo to `uploads/attendance/` with daily salary snapshot, and computes total minutes worked + Haversine checkout distance (`CHECK OUT`). |
| `/employee/expenses` | [EmployeeExpenses.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/employee/EmployeeExpenses.jsx) | Field expense submission modal (`Amount ₹`, `Category`: Travel / Food & Meals / Material / Fuel / Other, `Description`, receipt image upload stored in `uploads/expenses/`) and personal claim history grid with `PENDING / APPROVED / REJECTED` status badges. |
| `/employee/sites` | [EmployeeSites.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/pages/employee/EmployeeSites.jsx) | Dedicated branch search & self-assignment directory (search by branch code/name + state dropdown), pick or un-pick active sites (`POST /me/assign-site` triggers automatic OpenStreetMap geocoding when coordinates are missing). |
| `/employee/security-requirements` (+ `/new`, `/:id/edit`) | `SecurityFormsList.jsx`, `SecurityFormEdit.jsx` | Employees can create, view, edit, and print only the security forms linked to their own `employee_id`. |

---

## 5. Database Schema (22 Tables in MySQL `u101035553_invoice`)

Auto-created and migrated safely via [setup.php](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/setup.php):

1. **Billing:** `vendors`, `clients`, `invoices` (unique `invoice_no`, `PENDING/ONGOING/COMPLETED/DRAFT`, `terms_conditions`, `signature_image`), `invoice_items` (`ON DELETE CASCADE`)
2. **Auth & Admin:** `admin_users` (`is_super_admin`, `is_active`, `session_token`), `email_verifications` (`otp_hash`, `expires_at`, `attempts`, `verified_at`), `audit_logs`
3. **Workforce & Sites:** `sites` (`code` unique, `operational_status`, `requirements_note`, `latitude`, `longitude`, `geofence_radius`), `teams`, `employees` (`emp_id` unique, `daily_salary`, `email`, `status`, `is_active`), `employee_sites` (unique `employee_id, site_id`), `site_assignments`
4. **Attendance & Expenses:** `attendance` (unique `employee_id, attendance_date`, check-in/out photos, coordinates, distances, `working_minutes`, `daily_salary_snapshot`, `earned_salary`), `expenses` (`category`, `amount`, `receipt_photo`, `status`)
5. **Work Orders & Checklist Foundation:** `checklist_templates` (seeded `'DSC Panel Standard'`), `checklist_items`, `work_orders`, `work_order_checklist`, `work_photos`
6. **Security Surveys:** `security_equipment_master` (26 seeded items e.g. `Camera`, `PIR`, `G.B.D`, `Sesmic`, `DSC Panel`, `Fire Panel`, etc.), `security_forms` (`uuid`, `employee_id`, `branch_code`, `section_configs`), `security_form_items` (`SECTION / REQUIREMENT / INSTALLATION`)

---

## 6. REST API Endpoints (`invoice_backend/api/`)

All frontend requests target `/invoice_backend/api/*` (routed cleanly by [index.php](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/api/index.php), with shared email delivery in [mail_helper.php](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/api/mail_helper.php)):

- **Public Auth (`index.php`):**
  - `POST /login`, `POST /logout`, `POST /send-login-otp`, `POST /verify-login-otp`, `POST /resend-email-otp`
- **Session & Settings (`index.php`):**
  - `GET /check-auth`, `POST /admin/update-credentials`
- **Invoicing & Vendors (`index.php`, `export.php`):**
  - `GET /next-invoice-no`, `GET|POST /invoices`, `GET|PUT|DELETE /invoices/:id`, `PUT /invoices/:id/status`, `GET /invoices/:id/pdf` (Dompdf), `GET /invoices/:id/excel` (PhpSpreadsheet `.xlsx`), `GET|POST /vendors`
- **Workforce, Attendance, Sites & Teams (`attendance_routes.php`):**
  - **Admin:** `GET /admin/dashboard`, `GET /admin/attendance-report`, `GET /admin/attendance-list`, `PUT /admin/attendance/update-status`, `DELETE /admin/attendance/delete`, `POST /admin/send-new-employee-otp`, `POST /admin/verify-new-employee-otp`, `GET|POST /admin/employees`, `GET|PUT|DELETE /admin/employees/:id`, `POST /admin/employees/bulk-delete`, `GET /admin/employees/:id/salary-report`, `POST /admin/employees/:id/reset-password`, `GET|POST /admin/teams`, `PUT|DELETE /admin/teams/:id`, `GET|POST /admin/sites`, `POST /admin/sites/bulk`, `POST /admin/sites/bulk-delete`, `PUT|DELETE /admin/sites/:id`
  - **Employee (`/me`):** `GET /me`, `GET /me/attendance`, `GET /me/salary-report`, `POST /me/site-status`, `GET|POST /me/sites`, `POST /me/assign-site`, `POST /me/unassign-site`, `POST /attendance/check-in`, `POST /attendance/check-out`
- **Expenses (`expense_routes.php`):**
  - `GET /expenses` (Admin), `PUT /expenses/:id/status` (Admin), `DELETE /expenses/:id` (Admin), `GET|POST /my-expenses` (Employee)
- **Security Equipment & Surveys (`security_routes.php`):**
  - `GET|POST /security-equipment`, `GET|POST /security-forms`, `GET|PUT|DELETE /security-forms/:id`
- **Super Admin Controls (`superadmin_routes.php`):**
  - `GET|POST /superadmin/admins`, `PUT /superadmin/admins/:id/toggle`, `PUT /superadmin/admins/:id/password`, `PUT /superadmin/employees/:id/password`, `PUT /superadmin/employees/:id/toggle`

---

## 7. Server Configuration (`.htaccess`) & CI/CD Deployment

### Apache `.htaccess` Rules
1. **SPA Router ([frontend/public/.htaccess](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/public/.htaccess) & `deploy_folder/.htaccess`):**
   - Sets `DirectoryIndex index.html index.php`, excludes `^/invoice_backend/` from React routing, and falls back unknown paths to `/index.html` for `react-router-dom`.
2. **Backend Security ([invoice_backend/.htaccess](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/.htaccess)):**
   - Denies public HTTP reads of `.env`, `composer.(json|lock|phar)`, `.sql`, `.log`, and `.zip`.
3. **API Front Controller ([invoice_backend/api/.htaccess](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/api/.htaccess)):**
   - Rewrites clean `/api/...` routes internally to `index.php [QSA,L]`.

### Environment & GitHub Actions FTP Pipeline ([deploy.yml](file:///c:/xampp/htdocs/harshit_invoice_website/.github/workflows/deploy.yml))
- **Environment Loader ([db.php](file:///c:/xampp/htdocs/harshit_invoice_website/invoice_backend/api/db.php)):** Reads `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `RESEND_API_KEY`, and `RESEND_FROM_EMAIL` from `invoice_backend/.env` or `invoice_backend/api/.env` (with BOM stripping and explicit JSON HTTP 500 error if `.env` is missing in production).
- **CI/CD Workflow (`push` to `main` / manual dispatch):**
  1. Builds React bundle (`frontend/dist`) using Node 20.
  2. Installs PHP 8.2 Composer dependencies (`--no-dev --optimize-autoloader`), compares `composer.lock` SHA-256 against remote `vendor_version.txt`, and packages/extracts `vendor.zip` only when changed.
  3. Generates `invoice_backend/.env` from GitHub Secrets (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, etc.) when present, otherwise preserves existing server `.env`.
  4. Mirrors files to Hostinger via `lftp` (preserving server `.env`, `uploads/`, and `vendor/`), cleans repo-only folders (`frontend/`, `.github/`, etc.), and automatically runs `setup.php` + `update_security_schema.php`.
