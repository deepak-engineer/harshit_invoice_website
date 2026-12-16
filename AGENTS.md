# Crons Invoice & Workforce: Agent Rules (always on)

## Repo

- Monorepo: `web/` (React 19 + Vite, keep Astryx + Tailwind), `app/` (Expo React Native, Android only), `backend/` (PHP 8.2 + PDO MySQL, webroot entrypoints in `backend/public/`), `packages/shared/` (TypeScript), `docs/` (`app.md`, `theme.md`, `openapi.yaml`, `decisions.md`, `audit.md`, `threat-model.md`, `deploy-and-rollback.md`, `android-release.md`, `restructure-plan.md`).
- `docs/app.md` describes the system architecture alongside the codebase; code is the truth and mismatches belong in `docs/decisions.md`.

## DRY / WORA

- One source of truth per rule. Money, payroll, holidays, geofence and status transitions live ONLY in `backend/src/Services`. Clients render server results; they never recompute them.
- Share through `packages/shared`: types, zod schemas, enums, formatters (`formatINR`, IST dates), API client generated from `docs/openapi.yaml`. Do not share UI between DOM and React Native; share design tokens only.
- Search before writing or reading whole files (`rg`, `git grep`); read only targeted line ranges when needed. A second copy is a smell, a third is a bug: extract it.
- React: one responsibility per component, under ~150 lines, typed props, logic in hooks, no business rules in JSX. Feature folders `features/<name>/{components,hooks,api}`. Build shared primitives once: DataTable, FilterBar, BulkActionBar, ConfirmDialog, StatCard, StatusBadge, EmptyState, ErrorState, MapView.
- Data fetching: TanStack Query. Forms: react-hook-form + zod from `packages/shared`.
- PHP: `declare(strict_types=1)`, PSR-12. Controller (thin) -> Service (rules) -> Repository (PDO prepared statements only). No SQL in controllers, no logic in route files.

## Money & time

- Money = integer paise (BIGINT). No float math anywhere. Percentages as basis points. Round half-up once per line item.
- Store instants in UTC; derive business dates in Asia/Kolkata. Never trust client time for business dates.

## Security (non-negotiable)

- Deny by default. Every endpoint passes a Policy check. The acting user comes from the auth context, never from request body or URL alone.
- Prepared statements only. Validate all input against the OpenAPI schema; reject unknown fields.
- No secrets, passwords, tokens or default credentials in code, seeds, logs or git. `.env` outside webroot. Gitleaks in CI.
- Never log OTPs, tokens, passwords or coordinates. Audit-log (who/when/before/after) every change to attendance, salary, payroll periods, site assignments, admin accounts, and trail views.
- Never touch the production DB, `.env` or `uploads/`. Local XAMPP and staging only.

## Layout (fixed)

- `web/` = website only. `app/` = Android app only. `backend/` = the single shared PHP backend used by BOTH (`backend/public/` maps to server `public_html/invoice_backend/`). `packages/shared/` = TypeScript shared by web and app (no React/DOM/React Native imports). `docs/` = documentation.
- Server folder stays `invoice_backend/` (deploy maps `backend/public/` -> `public_html/invoice_backend/`, keeping non-public `src/`, `migrations/`, `bin/` outside `public_html`). Clients use `/api/v1` (root/`public_html` `.htaccess` rewrites `/api/v1/*`; `/invoice_backend/api/*` kept for legacy web routes).
- Tooling dot-folders: Antigravity loads `.agents/` (`agents/` + `skills/`) natively; `.agent/workflows/` holds non-duplicate slash workflows; `.gsd/`, `.gemini/`, `adapters/`, and `scripts/` are GSD support tooling.

## TypeScript & PHP Static Analysis

- `web/`, `app/`, `packages/shared/` are 100% TypeScript. No new `.js`/`.jsx` files (config files excepted).
- `tsconfig`: `strict: true`, `noUncheckedIndexedAccess: true`. `any` is banned: use `unknown` and parse with zod at every boundary (API, storage, route params).
- API types come only from `docs/openapi.yaml`. Never hand-write the same DTO twice. No `as` casts to silence errors.
- CI must pass `tsc --noEmit` on every package. Backend must pass PHPStan level 8.

## Process & Git/Shell Discipline

- Plan first. One phase per session. Small atomic commits (`type(scope): description`), one concern each; confirm commit landed with `git log -1 --oneline`; never `--allow-empty`.
- Windows PowerShell 5.1 does not support `&&` or `||` command chaining: run sequential commands with `;` and explicit exit-code checks.
- Tests first for payroll, geofence, auth, site claiming and authorization (IDOR matrix). Never accept "it should work" — capture real command, test, or UI proof before saying "done".
- Never invent endpoints: change `docs/openapi.yaml` first, then code.
- End of each phase: summary, files changed, how to verify, open risks. Then STOP and wait for approval.

## Single source of rules

- `AGENTS.md` is the ONLY rules file. Other rule/style files (`PROJECT_RULES.md`, `GSD-STYLE.md`, `.gemini/GEMINI.md`, `adapters/*.md`) are optional GSD tooling references and must never contradict `AGENTS.md`.
