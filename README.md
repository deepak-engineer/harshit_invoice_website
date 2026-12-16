# Crons Invoice & Field Operations Monorepo

Full-stack invoicing, field-engineer attendance, integer-paise payroll, geofenced site management, teams, live tracking/routing, expense tracking, and security surveys.

## Repository Layout

```text
├── web/                # React 19 + TypeScript + Vite 8 + Astryx + Tailwind v4 web portal
├── app/                # Expo SDK 58 + React Native 0.88 TypeScript Android app (online.crons.workforce)
├── backend/            # Unified PHP 8.2 OOP domain services, PDO MySQL repos, migrations, CLI crons, PHPUnit & PHPStan
│   ├── src/            # Controllers, Services, Repositories, Policy, Http, Routing, Geo, Money, Security
│   ├── migrations/     # Idempotent forward-only SQL migrations (0001-0010)
│   ├── bin/            # CLI-only runners (migrate, create-admin, close-open-attendance, purge-location-pings, geocode-sites)
│   ├── tests/          # PHPUnit suite (contracts, payroll, geofence, IDOR policy matrix)
│   └── public/         # Apache webroot entrypoints (deployed to server public_html/invoice_backend/)
├── packages/shared/    # `@crons/shared`: OpenAPI-generated TypeScript types/client, Zod schemas, INR/IST helpers, design tokens
└── docs/               # Canonical OpenAPI contract, architecture docs, security audits & runbooks
```

See [AGENTS.md](AGENTS.md) for engineering rules and [docs/app.md](docs/app.md) for full architecture documentation.

## Common Commands

```powershell
# Shared OpenAPI codegen, typecheck & tests
npm --workspace=@crons/shared run generate
npm --workspace=@crons/shared run typecheck
npm --workspace=@crons/shared run test

# Web portal
npm --workspace=web run typecheck
npm --workspace=web run lint
npm --workspace=web run build

# Android app
npm --workspace=app run typecheck

# Backend (PHP 8.2)
php backend/vendor/bin/phpunit -c backend/phpunit.xml
php backend/vendor/bin/phpstan analyse -c backend/phpstan.neon
php backend/bin/migrate.php
```
