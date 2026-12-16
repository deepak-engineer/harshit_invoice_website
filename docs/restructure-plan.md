# Phase R — Repository Restructure & TypeScript Migration Plan (`docs/restructure-plan.md`)

**Branch:** `chore/restructure-ts` (created from `main` at `02cbfd7`; no remote pushes, `main` untouched)  
**Scope:** Step 1 Inventory completed cleanly with zero source/layout changes.

---

## 1. Root-Level Inventory & Classification

The repository root contains **14 directories** and **10 files** (`24` entries total, excluding gitignored local dependency/build caches):

| Entry | Type | Size / Count | Classification | Tool-Generated / Managed By | Planned Step 2 Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `.git/` | Dir | — | **tooling** | Git | Keep untouched |
| `.github/` | Dir | 5 workflows | **tooling** | Project-maintained CI/CD | Update workflow paths & add TypeScript + PHPStan checks |
| `.agent/` | Dir | 27 `.md` files (`workflows/`) | **tooling** | GSD workflow installer | Keep (`workflows/` defines `/plan`, `/execute`, `/debug`, etc.) |
| `.agents/` | Dir | 17 files (`5` agents, `12` skills) | **tooling** | Antigravity / GSD skills installer | Keep (loaded directly by Antigravity `<skills>` and `invoke_subagent`) |
| `.gemini/` | Dir | 1 file (`GEMINI.md`) | **tooling** | GSD / Gemini config | Keep & update link from `PROJECT_RULES.md` to `AGENTS.md` |
| `.gsd/` | Dir | 28 files (`examples/`, `templates/`) | **tooling** | GSD template scaffold | Keep tooling templates (`examples/`, `templates/`) |
| `adapters/` | Dir | 3 `.md` files | **tooling** | GSD model adapters (`CLAUDE`, `GEMINI`, `GPT_OSS`) | Keep & update header pointers from `PROJECT_RULES.md` to `AGENTS.md` |
| `scripts/` | Dir | 16 scripts (`.ps1` / `.sh`) | **tooling** | GSD validators (`validate-all.ps1`, `search_repo.*`) | Keep |
| `docs/` | Dir | 6 files (`openapi.yaml`, etc.) | **docs** | Project documentation | Keep canonical docs here; move `app.md` & `theme.md` into `docs/` |
| `frontend/` | Dir | 74 `src` code files + assets/configs (`node_modules/`, `dist/` tool-generated) | **app code** | Vite / npm (`node_modules/`, `dist/` gitignored) | `git mv frontend web`; prune proven-unused Vite starter & `face-api` weights |
| `app/` | Dir | 26 TS/TSX + 2 JS configs (`android/`, `.expo/`, `node_modules/` tool-generated) | **app code** | Expo SDK 58 / Gradle CNG / npm | Keep `app/`; integrate into root npm workspace & enable `noUncheckedIndexedAccess` |
| `packages/` | Dir | `packages/shared` (15 tracked files; `node_modules/` tool-generated) | **app code** | OpenAPI codegen (`generate-from-openapi.mjs`) & npm | Keep; workspace-link with `web/` & `app/` and enable `noUncheckedIndexedAccess` |
| `backend/` | Dir | 94 `.php`, 10 `.sql`, 1 `.mjs`, 3 config/env (`.phpunit.result.cache` tool-generated) | **app code** | PHPUnit / PHP 8.2 | Merge `invoice_backend/` webroot & Composer manifest here as ONE `backend/` |
| `invoice_backend/` | Dir | 21 `.php`, 3 `.sql`, 7 config/lock/phar/log/img (`vendor/` tool-generated) | **app code + leftover** | Composer (`vendor/`) + Apache HTTP adapters | Merge active entrypoints into `backend/public/` (deploy maps -> server `public_html/invoice_backend/`) |
| `.gitignore` | File | 539 B | **tooling** | Git | Update paths (`frontend/` -> `web/`, `invoice_backend/vendor/` -> `backend/vendor/`, untrack `.env`) |
| `.gitleaks.toml` | File | 414 B | **tooling** | Gitleaks CI | Keep & ensure paths align (`backend/`, `packages/shared/`, `docs/`) |
| `AGENTS.md` | File | 3,792 B (uncommitted edits in working tree) | **tooling** | Project canonical rules | Keep at repo root as **single source of truth**; merge non-contradictory rules |
| `PROJECT_RULES.md` | File | 9,465 B | **tooling / leftover GSD** | GSD installer | Remove contradictions with `AGENTS.md`; convert into thin stub redirecting to `AGENTS.md` |
| `GSD-STYLE.md` | File | 6,981 B | **tooling / leftover GSD** | GSD installer | Remove contradictions ("solo developer", enterprise bans); align with `AGENTS.md` |
| `model_capabilities.yaml` | File | 2,943 B | **tooling / leftover GSD** | GSD optional config | Keep or move under `.gsd/` (check validator dependencies first; optional per header) |
| `VERSION` | File | 7 B (`1.6.0`) | **tooling / leftover GSD** | GSD version marker | Keep at root only if GSD `/update` expects it; document clearly |
| `README.md` | File | 3,471 B | **docs** | Manual project README | Update stale `/frontend` & `/invoice_backend/api` text to match new monorepo |
| `app.md` | File | 11,677 B | **docs** | Generated platform summary | `git mv app.md docs/app.md`; update path references |
| `theme.md` | File | 17,059 B | **docs / leftover** | Prior portfolio/theme spec (`crons_portfolio` + Astryx) | `git mv theme.md docs/theme.md` cleanly as historical visual-token reference |

### `.agent` vs `.agents` Duplication Verdict
- **Not duplicated.**
  - `.agent/workflows/` holds **27 slash-command workflow prompts** (`add-phase.md`, `plan.md`, `execute.md`, `verify.md`, etc.).
  - `.agents/` holds **5 subagent definitions** (`.agents/agents/gsd-{debugger,executor,planner,researcher,verifier}.md`) and **12 skills** (`.agents/skills/*/SKILL.md`).
- **Active Antigravity resolution:** Verified directly in this Antigravity session's `<skills>` and `<subagents>` tool registry that Antigravity reads `.agents/skills/*/SKILL.md` and `.agents/agents/gsd-*.md`. Keep **both** `.agent/` and `.agents/` intact (`scripts/validate-all.ps1` validates both).

---

## 2. `backend/` vs `invoice_backend/` Comparison

| Dimension | `backend/` | `invoice_backend/` |
| :--- | :--- | :--- |
| **Role** | Authoritative PHP 8.2 OOP domain backend & test suite (`App\*`). | Apache HTTP front-controllers (`/api`, `/api/v1`), legacy procedural API scripts, uploads root, & Composer `vendor/` host. |
| **Authority Status** | **Authoritative domain logic** (`Controllers`, `Services`, `Repositories`, `Policy`, `Http`, `Geo`, `Routing`, `Money`, `Security`, `Migrations`, `bin/`, `tests/`). | **Active HTTP entrypoint & Composer host** (`deploy.yml` pushes to Hostinger `public_html/invoice_backend/`; web & mobile hit `/invoice_backend/api/*`). |
| **Autoloading & Vendor** | Has **no** `composer.json` or `vendor/` of its own (`bin/bootstrap.php`, `bin/migrate.php`, and `tests/bootstrap.php` reach into `../../invoice_backend/vendor/autoload.php`). | Owns `composer.json`, `composer.lock`, `composer.phar`, `vendor/`. **Divergence:** `composer.json` declares `"psr-4": { "App\\": "src/" }`, which is broken inside `invoice_backend/` (workarounds in `api/db.php`, `bin/bootstrap.php`, and `tests/bootstrap.php` manually register `App\` -> `backend/src/`). |
| **Apache / Env Config** | `backend/.htaccess` (`Require all denied`), `backend/.env.example` (**missing** Phase 4 vars: `NOMINATIM_USER_AGENT`, `ORS_API_KEY`, `OSRM_BASE_URL`, `MAP_TILE_URL`, `LOCATION_RETENTION_DAYS`, `ROUTE_RATE_LIMIT_MAX`). | `invoice_backend/.htaccess`, `invoice_backend/api/.htaccess`, `invoice_backend/.env.example` (complete 38-line template including Phase 4 vars). |
| **Database & Schema** | `backend/migrations/0001`–`0010` (`MigrationRunner` via CLI). | `api/schema.sql`, `api/update_schema.sql`, `api/add_teams.sql` (**superseded**), plus 10 CLI-locked `403` maintenance stubs (`setup.php`, `import_sites.php`, `api/setup.php`, `api/run_update.php`, `api/update_security_schema.php`, `api/migrate_sites.php`, `api/migrate_security_forms.php`, `api/dump_employees.php`, `api/add_demo_sites.php`, `api/insert_dummy_sites.php`). |
| **Active HTTP Controllers** | `src/Http/V1Application.php` + 10 controllers (`Auth`, `AppConfig`, `Attendance`, `Dashboard`, `Location`, `Payroll`, `Routing`, `Site`, `Team`, `Workforce`). | `api/v1/index.php` (delegates to `V1Application`), `api/db.php`, `api/auth.php`, `api/mail_helper.php`, `api/export.php`, `api/attendance_helper.php`, plus active legacy procedural `/api/*` handlers (`index.php`, `attendance_routes.php`, `expense_routes.php`, `security_routes.php`, `superadmin_routes.php`). |
| **Tracked Leftovers** | `backend/.phpunit.result.cache` (gitignored, untracked). | `error.log` (1,936 B), `api/harshit_signature.png` (204,570 B — unreferenced), `uploads/employees/6ab4a07a14950.png` (544,216 B — unreferenced sample upload; production `uploads/` preserved on Hostinger). |

### Legacy `/api` Usage Still Active in `frontend/src/`
14 frontend files still import default `api` (`/invoice_backend/api`):
- Invoices & Vendor billing (`Dashboard.jsx`, `InvoiceForm.jsx`, `VendorSettings.jsx`)
- Admin management & photo modal (`AdminManagement.jsx`, `EmployeeManagement.jsx` — hybrid `api` + `v1Api`, `PhotoUploadModal.jsx`)
- Security forms & legacy helper routes (`SecurityFormsList.jsx`, `SecurityFormEdit.jsx`, `SiteBulkImportModal.jsx`, `SiteManagement.jsx` export/bulk paths, `TeamManagement.jsx`, `useAttendancePage.js`, `EmployeeDashboard.jsx`)

**Conclusion:** Merging `invoice_backend/` and `backend/` into ONE `backend/` with `backend/public/` (mapped in CI deploy to Hostinger `public_html/invoice_backend/`) eliminates the broken Composer split, deduplicates `.env.example`, preserves every live `/invoice_backend/api/*` and `/invoice_backend/uploads/*` URL, and keeps `src/`, `migrations/`, `bin/`, and `tests/` outside `public_html/`.

---

## 3. Tracked File Counts by Extension (`git ls-files`)

| Folder | `.ts` | `.tsx` | `.js` | `.jsx` | `.php` | `.sql` | Other Tracked Files | Total Tracked |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- | ---: |
| `frontend/` (all) | 0 | 0 | **19** | **58** | 0 | 0 | `.svg` (8), `.png` (7), `.json` (6), `(no-ext)` (5 models/weights), `.pdf` (2), `.html` (2), `.css` (2), `.jpeg` (1), `.ico` (1), `.webmanifest` (1), `.gitignore` (1), `.env` (1), `.md` (1), `.htaccess` (1), `.cjs` (1) | **115** |
| └─ `frontend/src/` only | 0 | 0 | **16** | **58** | 0 | 0 | `.png` (7), `.svg` (7), `.css` (2), `.jpeg` (1), `.ico` (1), `.pdf` (1), `.html` (1), `.webmanifest` (1) | **95** |
| `app/` (all) | **11** | **15** | **2** (`metro.config.js`, `withAndroidHygiene.js`) | 0 | 0 | 0 | `.png` (6), `.json` (3), `.example` (1), `.gitignore` (1), `.md` (1 `app/AGENTS.md`), `(no-ext)` (1 `LICENSE`) | **41** |
| └─ `app/src/` only | **9** | **14** | 0 | 0 | 0 | 0 | — | **23** |
| `packages/` (`packages/shared`) | **8** | 0 | 0 | 0 | 0 | 0 | `.mjs` (3), `.json` (3), `.gitignore` (1) | **15** |
| `backend/` | 0 | 0 | 0 | 0 | **94** (`src`: 71, `tests`: 17 + 1 `.php` inside `parity/` = 18 total test files incl. 1 `.mjs`, `bin`: 6) | **10** | `.mjs` (1 `run_parity_check.mjs`), `.xml` (1 `phpunit.xml`), `.htaccess` (1), `.example` (1) | **109** |
| `invoice_backend/` | 0 | 0 | 0 | 0 | **21** | **3** | `.png` (2), `.htaccess` (2), `.phar` (1), `.log` (1), `.lock` (1), `.example` (1), `.json` (1) | **33** |

---

## 4. Complete Catalog of Old-Name Path References

### A. CI/CD Workflows (`.github/workflows/`)
- `.github/workflows/deploy.yml`:
  - Triggers/filters reference `'backend/**'`, `'invoice_backend/**'`, `'frontend/**'`.
  - Lines 62–63, 71: runs `(cd invoice_backend && php composer.phar ...)`, `phpunit -c backend/phpunit.xml`, `(cd frontend && npm ci && npm run build)`.
  - Lines 91–118: stages separate `deploy_backend/backend` + `deploy_backend/invoice_backend`, deletes `invoice_backend/{.env,tests,error.log,vendor}`, zips `vendor/`, mirrors `deploy_backend/backend -> domains/invoice.crons.online/backend` and `deploy_backend/invoice_backend -> domains/invoice.crons.online/public_html/invoice_backend`.
  - Lines 175–198: copies `frontend/dist/.`, mirrors to `domains/invoice.crons.online/public_html` excluding `invoice_backend/**`.
- `.github/workflows/backend-ci.yml`: filters & steps target `backend/**`, `invoice_backend/**`, `working-directory: invoice_backend`, `php -l` across both, `php invoice_backend/vendor/bin/phpunit -c backend/phpunit.xml --testdox`, `php backend/bin/migrate.php`.
- `.github/workflows/web-ci.yml`: filters & steps target `'frontend/**'`, `working-directory: frontend` (`Layout.jsx` check).
- `.github/workflows/ci-security.yml`: runs `composer.phar audit` in `invoice_backend` and `npm audit` across `packages/shared frontend app`.
- `.github/workflows/android-ci.yml`: uses `packages/shared` & `app/` (no `frontend/`/`invoice_backend/` ref, add workspace check).

### B. Web Build, Configs, Apache & Root Ignores
- `.gitignore`: `invoice_backend/.env`, `invoice_backend/api/.env`, `invoice_backend/vendor/`, `frontend/dist/`, `frontend/.vite/` (misses `frontend/.env`, which is currently tracked in git!).
- `frontend/package.json`: `"name": "frontend"`.
- `frontend/vite.config.js`: proxies `/invoice_backend/api` and `/invoice_backend/uploads` -> `http://localhost/harshit_invoice_website`; aliases `@crons/shared` -> `../packages/shared/src/index.ts`.
- `frontend/index.html`: `<script type="module" src="/src/main.jsx">` -> update to `/src/main.tsx`.
- `frontend/public/.htaccess`: `RewriteCond %{REQUEST_URI} !^/invoice_backend/` (needs explicit rewrite `/api/v1(/.*)?$` -> `/invoice_backend/api/v1/index.php` while keeping `!^/invoice_backend/`).
- No root `.htaccess` currently exists (must create root `.htaccess` for local XAMPP routing `/api/v1/*` & legacy `/invoice_backend/*` aliases -> `backend/public/`).

### C. Frontend Web Source (`frontend/src/`)
- `frontend/src/utils/api.js`:
  - `API_BASE_URL = import.meta.env.VITE_API_URL || '/invoice_backend/api'`
  - `API_V1_BASE_URL = import.meta.env.VITE_API_V1_URL || `${API_BASE_URL}/v1``
  - **Step 2 transition:** Default `VITE_API_V1_URL` can target `/api/v1` (served via root/public `.htaccess` -> `invoice_backend/api/v1/index.php`), while keeping `VITE_API_URL || '/invoice_backend/api'` intact for the 14 files still using legacy routes until migrated in future web phases.
- `frontend/src/pages/Dashboard.jsx` (line 78) & `frontend/src/pages/InvoiceForm.jsx` (lines 471, 480): fallback `import.meta.env.VITE_API_URL || '/invoice_backend/api'`.
- `frontend/src/pages/admin/EmployeeManagement.jsx` (lines 606, 613, 979): builds upload URL `${api.defaults.baseURL.replace(/\/api$/, '')}/uploads/employees/${...}`.

### D. Backend & Legacy Adapters (`backend/` + `invoice_backend/`)
- `invoice_backend/api/db.php`: hardcodes `../../backend/src/` and `../../backend/src/Config/EnvLoader.php`.
- `invoice_backend/api/export.php`: requires `__DIR__ . '/../vendor/autoload.php'`.
- `invoice_backend/setup.php` & `invoice_backend/api/{run_update,update_security_schema,migrate_sites,migrate_security_forms}.php`: reference `backend/src/Migrations/MigrationRunner.php` and `backend/bin/migrate.php`.
- `backend/bin/bootstrap.php` & `backend/bin/migrate.php`: require `__DIR__ . '/../../invoice_backend/vendor/autoload.php'`.
- `backend/src/Config/EnvLoader.php` (lines 37–39): checks legacy `invoice_backend/.env` and `invoice_backend/api/.env` fallback paths.
- `backend/src/Http/Request.php` (line 87): regex `#(?:^|/)(?:invoice_backend/)?api/v1(/.*)?$#` (already supports BOTH `/api/v1` and `/invoice_backend/api/v1` cleanly).
- `backend/tests/bootstrap.php` (line 5): requires `__DIR__ . '/../../invoice_backend/vendor/autoload.php'`.
- `backend/tests/Phase0IntegrationTest.php` (lines 13, 98, 103, 108, 119): asserts against `/invoice_backend`, `/invoice_backend/.htaccess`, `/invoice_backend/api/.htaccess`, and `/frontend/public/.htaccess`.

### E. Android (`app/`) & Shared (`packages/shared/`)
- `app/.env.example`: `http://10.0.2.2/harshit_invoice_website/invoice_backend/api/v1` and `# EXPO_PUBLIC_API_URL=https://invoice.crons.online/invoice_backend/api/v1`.
- `app/app.config.ts` (line 4) & `app/src/config/env.ts` (line 8): default `'https://invoice.crons.online/invoice_backend/api/v1'` (note: `/invoice_backend/api/v1` remains valid on server; can also work on `/api/v1` once root `.htaccess` rewrite is live).
- `app/metro.config.js`: resolves `@crons/shared` and `node_modules` from `projectRoot` and `packages/shared` (will add repo root `node_modules` for npm workspaces hoisting).

### F. Docs & Rules
- `AGENTS.md`, `README.md`, `app.md`, `theme.md`, `PROJECT_RULES.md`, `GSD-STYLE.md`, `.gemini/GEMINI.md`, `adapters/*.md`, `docs/{audit.md, decisions.md, deploy-and-rollback.md, openapi.yaml, threat-model.md, android-release.md}`.

---

## 5. Baseline Verification & IDE "Problems" Triage

Executed against unmodified `HEAD` (`02cbfd7` + working-tree `AGENTS.md`):
- **PHP syntax lint (`C:\xampp\php\php.exe -l` across 115 `.php` files):** `0` errors.
- **PHPUnit (`backend/phpunit.xml`):** **`47 tests, 564 assertions` — PASS**.
- **`@crons/shared` (`tsc --noEmit` & `node --test`):** Typecheck clean, **`7/7` tests — PASS**.
- **`app/` (`tsc --noEmit`):** Typecheck clean (`0` errors).
- **`frontend/` Vite build (`npm run build`):** Built cleanly in `14.02s` (`3401 modules`).
- **Frontend Oxlint (`npm run lint`):** `0` errors, **`32` warnings** across 18 files (`react(set-state-in-effect)`: 18, `react(immutability)`: 6, `eslint(no-unused-vars)`: 4, `react-hooks(exhaustive-deps)`: 3, `react(only-export-components)`: 1).
- **Root cause of IDE "~57 Problems" (Step 4 triage target):**
  - `32` Oxlint React/JS warnings in `frontend/src` (will either be fixed cleanly where safe without changing behavior during `.tsx` migration or explicitly documented per warning).
  - Remaining IDE diagnostics come from mixed JS/TS workspace state (missing `typescript` + `tsconfig.json` in `frontend/`, Tailwind v4 `@theme` / `@custom-variant` CSS at-rules in `index.css`, and split `invoice_backend/composer.json` PSR-4 mismatch vs `backend/src/`). All three are directly addressed by Steps 2–4.

---

## 6. Approved Execution Plan for Steps 2–4 (Executed Only After `"go"`)

### Step 2: Restructure (Preserving History with `git mv`, Zero Behavior Changes)
1. **Safe Deletions First (Proven Unused Only):**
   - Delete `frontend/download-models.cjs` (`1,819 B`) and `frontend/public/models/` (`8` weight files, `12.47 MB`) — old `face-api.js` models unused after Phase 2 photo removal.
   - Delete `frontend/invoice.pdf` (`31,422 B`) — orphan sample PDF.
   - Delete unused Vite starter files: `frontend/src/App.css`, `frontend/src/assets/{hero.png, react.svg, vite.svg}`, `frontend/public/icons.svg`.
   - Delete `invoice_backend/error.log`, `invoice_backend/api/{schema.sql, update_schema.sql, add_teams.sql}`, `invoice_backend/api/harshit_signature.png`, `invoice_backend/api/dump_employees.php`.
   - Untrack `frontend/.env` via `git rm --cached` (keep local untracked `web/.env` intact without printing secrets).
   - **Review / Keep for now unless instructed:** `crons-logo-dark.svg`, `crons-logo-light.svg` (and duplicate copy files `crons-logo-darkcopy.svg`, `crons-logo-light copy.svg`), `holiday-list-2026.pdf`, `security_form.jpeg`, `vendor-authority-signatory/harshit_signature.png`, `uploads/employees/6ab4a07a14950.png`, plus the 9 CLI-locked PHP stub scripts (either move into `backend/public/` as `403` stubs or drop once `Phase0IntegrationTest` verifies `.htaccess` denies those paths with `403`).
2. **Rename Web (`git mv`):** `frontend/` -> `web/`.
3. **Merge Backend (`git mv`):**
   - Consolidate into ONE `backend/`:
     - `backend/composer.json` (fix PSR-4 `"App\\": "src/"` & `"Tests\\": "tests/"`), `backend/composer.lock`, `backend/composer.phar`.
     - Canonical `backend/.env.example` (incorporating Phase 4 keys from `invoice_backend/.env.example`).
     - `backend/public/` holding webroot HTTP entrypoints (`.htaccess`, `api/.htaccess`, `api/v1/index.php`, `api/{index,db,auth,mail_helper,export,attendance_helper,*_routes}.php`, `uploads/` gitkept empty or existing).
   - Update autoload lookup in `backend/public/api/db.php`, `backend/public/api/export.php`, `backend/bin/{bootstrap,migrate}.php`, and `backend/tests/bootstrap.php` so BOTH repo local layout (`backend/vendor/`) and Hostinger split layout (`public_html/invoice_backend/` + outside-webroot `backend/`) resolve cleanly.
4. **Apache Rewrites & Hostinger Mapping:**
   - **Root `.htaccess`** (local XAMPP & root fallback): rewrites `^api/v1(/.*)?$` -> `backend/public/api/v1/index.php` `[QSA,L]`, preserves `^invoice_backend/api/*` -> `backend/public/api/*` and `^invoice_backend/uploads/*` -> `backend/public/uploads/*`, blocks direct HTTP access to `backend/{src,migrations,bin,vendor,tests}`.
   - **`web/public/.htaccess`** (Hostinger `public_html/.htaccess`): preserves security headers, adds `RewriteRule ^api/v1(/.*)?$ /invoice_backend/api/v1/index.php [QSA,L]` before SPA fallback, and exempts `/invoice_backend/` and `/api/`.
   - **`.github/workflows/deploy.yml`:** maps `backend/{src,migrations,bin,.env.example}` -> `domains/invoice.crons.online/backend`, maps `backend/public/.` -> `domains/invoice.crons.online/public_html/invoice_backend`, builds `web/dist/` -> `domains/invoice.crons.online/public_html` (strictly excluding `web/`, `app/`, `packages/`, `docs/`, `scripts/` from public upload).
5. **NPM Workspaces & Single React Version:**
   - Add root `package.json` with `"workspaces": ["web", "app", "packages/*"]`, shared `react` `19.3.0` alignment, and updated `app/metro.config.js` + `web/vite.config.js`.
   - Confirm `@crons/shared` imports zero React, DOM, or React Native packages.
6. **Rules & Docs Consolidation:**
   - Merge useful non-contradictory engineering/git/shell rules from `PROJECT_RULES.md` and `GSD-STYLE.md` into `AGENTS.md`.
   - De-conflict `PROJECT_RULES.md`, `GSD-STYLE.md`, `.gemini/GEMINI.md`, and `adapters/*.md` to point to `AGENTS.md`.
   - `git mv app.md docs/app.md`, `git mv theme.md docs/theme.md`; update `README.md` & `docs/*`.

### Step 3: TypeScript & PHPStan Level 8 Migration
1. **`packages/shared` first:** Add `"noUncheckedIndexedAccess": true` to `tsconfig.json`, ensure clean OpenAPI generation (`npm run generate`) + Zod schemas + `CronsApiClient` covering every needed type.
2. **`web/` second:**
   - Add `typescript` (~`5.8` or unified root version), `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: true` only during intermediate commits -> `allowJs: false` at completion, `noEmit: true`).
   - Migration order: `src/utils/*` & `src/components/navConfig.ts` -> `src/hooks/*` & `src/context/*` -> `src/components/ui/*` & `src/components/*` -> `src/features/*/api/*`, `hooks/*`, `components/*` -> `src/pages/*` (`App.tsx`, `main.tsx`).
   - Zero `any`, zero `as` casts to silence errors, boundary validation via `zod`, fully typed component props. Fix or triage `oxlint` warnings cleanly without changing app behavior.
   - Update `web/index.html` script entry to `/src/main.tsx`. Finish with **zero `.js`/`.jsx` files inside `web/src/`**.
3. **`app/` third:** Add `"noUncheckedIndexedAccess": true` to `app/tsconfig.json`, resolve any indexed-access findings without `as`/`any`, verify workspace `@crons/shared` resolution.
4. **`backend/` PHPStan Level 8:** Add `phpstan/phpstan` dev dependency via Composer (`backend/composer.json`), add `backend/phpstan.neon` (`level: 8`, `paths: [src]`, excluding procedural legacy `public/api/*` only if baseline-documented or typed separately — fix findings cleanly or add minimal documented baseline).
5. **CI Path-Filtered Updates:** Update `.github/workflows/{backend-ci.yml, web-ci.yml, android-ci.yml, ci-security.yml, deploy.yml}` to run `tsc --noEmit` across every TS package, `oxlint`, `vite build`, `phpunit`, `phpstan analyse`, and `gitleaks`.

### Step 4: Verify & Triage (Then Stop)
- Run full PHPUnit suite (`IdorPolicyMatrixTest` + all suites), PHPStan level 8, `tsc --noEmit` in `packages/shared`, `web`, and `app`, `npm run lint`, `npm run build` (`vite build`), `deploy.yml` YAML validation + dry-run file mapping verification, IDE "Problems" triage report, and local XAMPP smoke test (login, check-in, payroll page).
