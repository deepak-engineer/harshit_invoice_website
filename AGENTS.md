# Crons Invoice & Workforce: Agent Rules (always on)

## Repo

- Monorepo: `web/` (React 19 + Vite, keep Astryx + Tailwind), `app/` (Expo React Native, Android only), `backend/` (PHP 8.2 + PDO MySQL), `packages/shared/` (TypeScript), `docs/` (openapi.yaml, decisions.md, audit.md).
- `app.md` describes the old system. Treat it as a hint; the code is the truth. Log every mismatch in `docs/decisions.md`.

## DRY / WORA

- One source of truth per rule. Money, payroll, holidays, geofence and status transitions live ONLY in `backend/src/Services`. Clients render server results; they never recompute them.
- Share through `packages/shared`: types, zod schemas, enums, formatters (`formatINR`, IST dates), API client generated from `docs/openapi.yaml`. Do not share UI between DOM and React Native; share design tokens only.
- Search before writing. A second copy is a smell, a third is a bug: extract it.
- React: one responsibility per component, under ~150 lines, typed props, logic in hooks, no business rules in JSX. Feature folders `features/<name>/{components,hooks,api}`. Build shared primitives once: DataTable, FilterBar, BulkActionBar, ConfirmDialog, StatCard, StatusBadge, EmptyState, ErrorState, MapView.
- Data fetching: TanStack Query. Forms: react-hook-form + zod from `packages/shared`.
- PHP: `declare(strict_types=1)`, PSR-12. Controller (thin) → Service (rules) → Repository (PDO prepared statements only). No SQL in controllers, no logic in route files.

## Money & time

- Money = integer paise (BIGINT). No float math anywhere. Percentages as basis points. Round half-up once per line item.
- Store instants in UTC; derive business dates in Asia/Kolkata. Never trust client time for business dates.

## Security (non-negotiable)

- Deny by default. Every endpoint passes a Policy check. The acting user comes from the auth context, never from request body or URL alone.
- Prepared statements only. Validate all input against the OpenAPI schema; reject unknown fields.
- No secrets, passwords, tokens or default credentials in code, seeds, logs or git. `.env` outside webroot. gitleaks in CI.
- Never log OTPs, tokens, passwords or coordinates. Audit-log (who/when/before/after) every change to attendance, salary, payroll periods, site assignments, admin accounts.
- Never touch the production DB, `.env` or `uploads/`. Local XAMPP and staging only.

## Process

- Plan first. One phase per session. Small commits, one concern each.
- Tests first for payroll, geofence, auth, site claiming and authorization (IDOR matrix). Lint + tests must pass before saying "done".
- Never invent endpoints: change `docs/openapi.yaml` first, then code.
- End of each phase: summary, files changed, how to verify, open risks. Then STOP and wait for approval.
