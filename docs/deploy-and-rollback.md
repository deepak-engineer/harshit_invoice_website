# Deployment, Cron & Rollback Runbook (`docs/deploy-and-rollback.md`)

**Production Order (Mandatory):** **`backend -> web -> android`**  
Never publish a web build or mobile release that expects new API schemas before `backend/` migrations and PHP code are live. Forward-only migrations `0001`–`0010` are designed to remain backward compatible with the prior deployed web/app version during the rollout window.

---

## 1. Hostinger Server Directory Layout

Place secrets and backend domain code **outside `public_html`** whenever Hostinger SSH/parent folders allow:

```text
~/domains/invoice.crons.online/
├── .env                          # Outside webroot secrets (DB_*, AUTH_TOKEN_SECRET, RESEND_*, ORS_*, MAP_TILE_URL)
├── backend/                      # Phase 0-5 domain services, repositories, policies, migrations, CLI scripts
└── public_html/
    ├── .htaccess                 # SPA fallback, /api/v1/* rewrite & security headers (deployed from web/dist/.htaccess)
    ├── index.html, assets/       # Built Vite bundle (web/dist/)
    └── invoice_backend/          # PHP entrypoint adapters (deployed from backend/public/), Composer vendor/, uploads/ (preserved across deploys)
```

> **Note:** [EnvLoader.php](file:///c:/xampp/htdocs/harshit_invoice_website/backend/src/Config/EnvLoader.php) checks parent directories above `public_html` (`../.env`, `../../.env`) before `backend/.env` or `invoice_backend/.env`. Keep `AUTH_TOKEN_SECRET` (`>= 32` chars) and `CORS_ALLOWED_ORIGINS=https://invoice.crons.online` set in `.env`.

---

## 2. Step-by-Step Deployment Order

### Step 1: Backend (`backend/` + `backend/public/` + Migrations)
1. Automated via [deploy.yml](file:///c:/xampp/htdocs/harshit_invoice_website/.github/workflows/deploy.yml) `deploy-backend` job (runs after PHPUnit, PHPStan, `@crons/shared`, and Gitleaks checks pass).
2. Deploys non-public `backend/` (`src/`, `migrations/`, `bin/`) outside `public_html` and maps `backend/public/` -> server `public_html/invoice_backend/` **before** `deploy-web`, preserving server `uploads/`, `vendor/`, and `.env`.
3. Run idempotent migrations over Hostinger SSH (or automated SSH step in `deploy.yml` when `SSH_HOST`/`SSH_USER`/`SSH_PRIVATE_KEY` are configured):
   ```bash
   php domains/invoice.crons.online/backend/bin/migrate.php
   ```
   Verify second run outputs `0 applied, 10 skipped`.
4. Smoke check public endpoint before deploying web:
   ```bash
   curl -fsS https://invoice.crons.online/invoice_backend/api/v1/app/config
   ```

### Step 2: Hostinger Cron Jobs (Set Once in hPanel -> Advanced -> Cron Jobs)
All scripts enforce `PHP_SAPI === 'cli'` and require zero HTTP exposure:
1. **Nightly Missed Checkout Transition (`00:10 IST` = `18:40 UTC` previous day):**
   ```bash
   40 18 * * * /usr/bin/php ~/domains/invoice.crons.online/backend/bin/close-open-attendance.php >> ~/logs/crons-attendance.log 2>&1
   ```
2. **Daily Location Ping Retention Purge (`02:30 IST` = `21:00 UTC` previous day):**
   ```bash
   0 21 * * * /usr/bin/php ~/domains/invoice.crons.online/backend/bin/purge-location-pings.php >> ~/logs/crons-purge.log 2>&1
   ```
3. **Optional Scheduled Batch Site Geocoding (`<= 1 req/s` Nominatim):**
   ```bash
   php ~/domains/invoice.crons.online/backend/bin/geocode-sites.php --limit=50
   ```

### Step 3: Web Portal (`web/dist/`)
1. Triggered cleanly by `deploy-web` (`needs: deploy-backend`) in [deploy.yml](file:///c:/xampp/htdocs/harshit_invoice_website/.github/workflows/deploy.yml).
2. Uploads built SPA bundle + security-hardened `.htaccess` (`CSP`, `HSTS`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy: geolocation=(self)`).
3. Smoke check login, `/admin/dashboard`, `/admin/locations`, `/admin/payroll`, and `/employee/expenses`.

### Step 4: Android App (`app/`)
1. Build signed release APK/AAB only after backend `/v1/*` and `app/config` (`min_app_version`) are live in production.
2. Follow [android-release.md](file:///c:/xampp/htdocs/harshit_invoice_website/docs/android-release.md) using production `.env` (`EXPO_PUBLIC_API_URL=https://invoice.crons.online/invoice_backend/api/v1`) and backed-up upload keystore environment variables.
3. Verify login -> location consent -> check-in -> check-out -> offline queue recovery -> route navigation on a physical Android device before raising `APP_MIN_VERSION`.

---

## 3. Rollback Procedures

### Web Rollback (Fastest, Seconds)
- Check out the previous healthy tag/commit locally or via GitHub Actions `workflow_dispatch`, rebuild `web/dist`, and sync `public_html/` (excluding `invoice_backend/`).
- Because API `/api/v1` preserves backward-compatible responses and legacy `/api` remains active, rolling back SPA static assets works cleanly without touching DB schema.

### Backend Code Rollback (Minutes)
- **Never drop or manually reverse applied `schema_migrations` (`0001`–`0010`) in production.** Every migration is additive/backward-compatible (`NULL`-defaulted new columns, new tables).
- Re-deploy previous healthy `backend/` (including `backend/public/`) commit via FTP/SSH without modifying `.env` or `uploads/`.
- If maintenance window is needed during emergency triage, toggle `APP_MAINTENANCE=true` and `APP_MAINTENANCE_MESSAGE="..."` in `.env` (takes effect immediately via `GET /v1/app/config`).

### Android Rollback / Force-Stop
- Set `APP_MAINTENANCE=true` in server `.env` to immediately pause mobile traffic, or roll out a hotfix AAB with bumped `versionCode` in [app.config.ts](file:///c:/xampp/htdocs/harshit_invoice_website/app/app.config.ts) and set `APP_MIN_VERSION` above the broken mobile version so affected clients land cleanly on `ForceUpdateScreen`.
- Do **not** alter `AUTH_TOKEN_SECRET` unless intentionally forcing a global mobile log-out/re-authentication.
