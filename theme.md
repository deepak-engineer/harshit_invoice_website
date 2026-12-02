# Website Theme, Design System & Full Architecture (`theme.md`)

Complete reference for **Deepak Chauhan — Full Stack & Cloud Engineer Portfolio** and **Crons Admin Workspace** (100% TypeScript codebase).

---

## 1. Tech Stack & Core Packages

### Frontend
- **Language:** TypeScript `^7.0.2` (`tsconfig.app.json`, `tsconfig.node.json`, `tsconfig.json`, `src/types/index.ts`, `src/vite-env.d.ts`)
- **Framework:** React `19.2.8` + Vite `8.2.0` (`@vitejs/plugin-react`)
- **Routing:** `react-router-dom` `7.18.2`
- **Design System:** `@astryxdesign/core` `0.7.17` (`Button`, `Badge`, `Theme`, `MediaTheme`, `LinkProvider`) + `@astryxdesign/theme-neutral` (`neutralTheme`) + `@stylexjs/stylex`
- **Styling:** Tailwind CSS `3.4.19` (`darkMode: 'class'`, `preflight: false` to harmonize with `@astryxdesign/core/reset.css`) + PostCSS + Autoprefixer
- **Animations & Motion:** `framer-motion` `12.43.0`
- **Icons:** `lucide-react` `1.28.0` & `react-icons` `5.7.0`
- **3D Rendering Dependencies:** `three`, `@react-three/fiber`, `@react-three/drei` (e.g., `RyukModel.tsx`)
- **Linting:** `oxlint` `1.75.0` (`.oxlintrc.json`)

### Backend & Database
- **Runtime & Server:** Node.js (native TypeScript type-stripping) + Express `5.3.0` (`server/index.ts`, `server/types.ts`)
- **Database Driver:** `mysql2` `3.26.0` (`server/db.ts`, XAMPP MySQL / MariaDB on `127.0.0.1:3306`)
- **Configuration:** `dotenv` `18.0.10` (`.env`, `.env.example`, `server/config.ts`)
- **Security:** Built-in `node:crypto` (`scrypt` salted password hashing + `timingSafeEqual` + RFC 7519 HMAC-SHA256 JWT) (`server/security.ts`)

---

## 2. Visual Theme & Design Tokens

### Color Palette

| Token / Usage | Light Mode | Dark Mode | Notes |
| --- | --- | --- | --- |
| **Page Canvas** | `#FAFAFA` | `#09090B` | Main body & primary section background |
| **Alternate Section Surface** | `#FFFFFF` | `#0E1015` | Alternating bands (`About`, `Projects`, `Community`, `Quote`) |
| **Card / Glass Surface** | `#FFFFFF` (`bg-white`, `bg-white/80`) | `rgba(24, 24, 27, 0.75)` (`bg-zinc-900/75`, `bg-zinc-900/65`) | Paired with `border-zinc-200` / `dark:border-zinc-800` |
| **Primary Text** | `#09090B` (`text-zinc-950`) | `#FAFAFA` (`text-zinc-50`) | High-contrast neutral ink |
| **Secondary / Muted Text** | `text-zinc-600` / `text-zinc-500` | `dark:text-zinc-400` | Captions, metadata, descriptions |
| **Brand Green (Availability / Status)** | `#10B981` (`emerald-500` / `emerald-600`) | `#34D399` (`emerald-400`) | Active indicators, live tags |
| **Brand Blue (Highlights & Links)** | `#2563EB` (`blue-600`) | `#60A5FA` (`blue-400`) | Section highlights, focus rings, gradients |
| **Brand Violet** | `#7C3AED` (`brand.purple`) | `violet-400` | AI/DevOps accent cards |
| **Crons Identity Purple** | `#3E0F8D` | `#9564DD` | Crons logo, Login focus accents, Admin sidebar active tab |
| **Crons Gold Accent** | `#E4DA72` | `#E4DA72` | Crons logo arrow & dark-mode bars/dot |
| **Footer Canvas** | `#09090B` (`bg-zinc-950`) | `#09090B` (`bg-zinc-950`) | Architectural Obsidian footer with `<MediaTheme mode="dark">` |

### Astryx Theme Overrides (`src/index.css`)
- **CSS Layer Order:** `@layer reset, base, astryx-base, astryx-theme, components, utilities;`
- **Light (`neutral`):** `--color-accent: #000000`, `--color-on-accent: #ffffff`, `--color-neutral: #f4f4f5`, `--color-text-primary: #09090b`
- **Dark (`neutral`):** `--color-accent: #18181b`, `--color-on-accent: #ffffff`, `--color-neutral: rgba(255, 255, 255, 0.14)`, `--color-text-primary: #ffffff`
- **Primary Button Contrast:** Black fill in light mode; `#18181b` charcoal with `1px solid rgba(255, 255, 255, 0.28)` border in dark mode; white label text in both modes.
- **Dark Native Controls:** `html.dark { color-scheme: dark; }` ensures native scrollbars, selects, and autofill inputs match dark mode.

### Typography (`index.html` & `tailwind.config.ts`)
- **Sans (`font-sans`):** `'Inter', system-ui, sans-serif` — body copy and UI controls
- **Display (`font-display`):** `'Plus Jakarta Sans', 'Inter', system-ui, sans-serif` — headings (`h1`–`h4`), titles, and cards
- **Mono (`font-mono`):** `'JetBrains Mono', ui-monospace, monospace` — section indices (`01 //`), eyebrows, tags, timestamps, badges, and labels
- **Serif (`font-serif`):** `'Instrument Serif', Georgia, serif` — editorial philosophy blockquote (`Quote.tsx`)

### Custom Utilities & Shadows (`src/index.css` & `tailwind.config.ts`)
- **`.bg-arch-grid`:** `48px × 48px` architectural hairline grid (`rgba(24,24,27,0.045)` in light, `rgba(255,255,255,0.04)` in dark)
- **`.bg-arch-dots`:** `20px × 20px` radial dot matrix
- **`shadow-card`:** `0 1px 2px rgba(9,9,11,0.04), 0 8px 24px -12px rgba(9,9,11,0.08)`
- **`shadow-card-hover`:** `0 4px 12px rgba(9,9,11,0.06), 0 20px 36px -16px rgba(9,9,11,0.12)`
- **`.no-scrollbar`:** Hides scrollbars across browsers while preserving scroll behavior

### Theme Switching (`src/context/ThemeProvider.tsx`)
- Persists theme in `localStorage` under `'portfolio-theme'`.
- Respects `window.matchMedia('(prefers-color-scheme: dark)')` on first visit and prevents FOUC via an inline `<head>` script in `index.html`.
- Toggles `.dark` on `document.documentElement` and passes `mode={theme}` to `<Theme theme={neutralTheme} mode={theme}>`.

### Motion & Ambient Effects (`src/components/ShootingStars.tsx`)
- **`variant="portfolio"` (`Hero.tsx`):** 12 diagonal shooting stars (`125px–175px` tails in `blue`, `emerald`, `indigo`) + 10 twinkling ambient stars.
- **`variant="white-mini"` (`LoginPage.tsx`):** 14 delicate small white glowing shooting stars (`46px–72px` tails, `w-1.5 h-1.5` glowing white heads) + twinkling white stars.

---

## 3. Adaptive Branding & Static Assets (`public/`)

- **Logo Component (`src/components/CronsLogo.tsx`):**
  - Renders the Crons vector emblem, `crons` wordmark, and `IT SERVICES / DIGITAL MARKETING / AUDIO DEVICES` tagline with a **100% transparent background** and an SVG `<mask>` cutout around the diagonal arrow so it merges cleanly into light or dark surfaces.
  - **Dark Mode Ink:** `#EEEEEE` primary strokes/text, `#9564DD` secondary loop, `#E4DA72` bars/dot/arrow.
  - **Light Mode Ink:** `#3E0F8D` primary strokes/text, `#9564DD` bars/dot/loop, `#E4DA72` arrow fill with `#3E0F8D` stroke.
- **Logo Files (`public/logo/`):**
  - `crons-logo-light.svg` / `crons-logo-light.png`
  - `crons-logo-dark.svg` / `crons-logo-dark.png`
- **Favicons & Manifest (`public/favicon/` & `public/favicon.svg`):**
  - `favicon.svg`, `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`, `site.webmanifest` (`Crons`, `#3E0F8D` theme color)
- **Images & Documents:**
  - `public/images/hero.JPG` (Hero portrait)
  - `public/images/col.PNG` & `public/images/33CBA375-A371-4FE6-9C31-5D48DF82F9E3.JPG` (About dual gallery)
  - `public/images/rscomputers-preview.png`, `public/images/verma-bakery-preview.jpg`, `public/images/cute_ai.png`, `public/images/cute_ai_agent_new.png`
  - `public/skills/skills.pdf` (Resume / Skills PDF)

---

## 4. Website Pages, Routes & Components

All routes are configured in `src/App.tsx` with lazy-loaded views and `Suspense` fallback (`PageFallback`).

| Route | Component | Chrome (`Navbar`, `Footer`, WhatsApp FAB) | Purpose & Features |
| --- | --- | --- | --- |
| `/` | Home Sections | Visible | Full portfolio landing experience (listed below) |
| `/projects` | `ProjectsPage.tsx` | Visible | Filterable archive (`All`, `Full-Stack`, `Mobile & AI`) + live preview / `ProjectModal` |
| `/clients` | `ClientsPage.tsx` | Visible | Active client showcase (**R S Computers & Services**) |
| `/blogs` | `BlogPage.tsx` | Visible | Filterable engineering articles + `ArticleModal` reader |
| `/docs` | `DocsPage.tsx` | Hidden (custom 3-col layout) | **Engbyte Docs** technical reference with `Ctrl/Cmd + K` search, collapsible left nav, and scroll-spy right TOC |
| `/contact` | `Contact.tsx` | Visible | Direct contact metadata (copyable email/phone, socials) + interactive inquiry form synced to MySQL `/api/inquiries` + Email/WhatsApp fallback |
| `/login` | `LoginPage.tsx` | Visible | Centered glassmorphic Admin Sign-In card with merged `CronsLogo`, `white-mini` shooting stars, show/hide password, Remember Me, redirects to `/dashboard` on auth |
| `/dashboard` | `AdminDashboard.tsx` + `AdminCrudModal.tsx` | Hidden (custom full-width admin shell) | Protected MySQL Admin Console with full CRUD & Select All / Bulk Delete across all tabs |
| `*` | `NotFound` | Visible | Clean `404 // Route Not Found` fallback with return CTA |

### Home Page (`/`) Section Breakdown
1. **Header (`Navbar.tsx`):** Sticky blurred top bar with `DC` monogram brand, floating pill navigation (`Home`, `Projects`, `Clients`, `Blog`, `Docs`, `Contact`) using Framer Motion `layoutId="navbar-active-pill"`, Theme toggle (`Sun`/`Moon`), `Login` / `Dashboard` button, `Let's Talk` CTA, and responsive mobile drawer.
2. **Hero (`Hero.tsx`):** Availability status pill (`Open`), gradient headline, CTA button group (`Explore Selected Work`, `Start a Conversation`, `Engbyte Docs`), 4 key engineering metric tiles, and studio portrait card (`hero.JPG`) with gradient bezel + ambient spotlight.
3. **01 // Engineering Profile (`About.tsx`):** Dual portrait gallery (`col.PNG` + workstation), engineering summary, and 3 core pillars (*Backend & Distributed Data*, *Frontend & Mobile Craft*, *Cloud, DevOps & AI Edge*) + copyable contact chips.
4. **02 // Technical Stack (`Skills.tsx`):** 30 technology cards filterable across 5 categories (`All`, `Backend & Data`, `Frontend & Mobile`, `Cloud & DevOps`, `AI & Architecture`) + link to `/skills/skills.pdf`.
5. **03 // Selected Systems (`Projects.tsx` & `ProjectModal.tsx`):** Featured 3-column browser-framed production builds (**RS Computers & Services · CRONS CCTV** `rscomputerssre.com`, **Jain Trading Co.** `jaintradingco.in`, and **Verma Bakery** `vermabakery.shop`) with optional inline live `iframe` preview and tabbed deep-dive case study modal.
6. **04 // Endorsements (`Clients.tsx`):** **Trusted by founders & engineering leaders.** spotlight slider displaying **approved** client reviews from MySQL (`GET /api/reviews`), interactive **Write a Review** modal (`POST /api/reviews` saved as `pending`), star ratings, and auto-rotating selector list.
7. **Community Banner (`Community.tsx`):** Dark obsidian (`<MediaTheme mode="dark">`) collaboration banner with quick channels (`LinkedIn`, `GitHub`, `WhatsApp`, `Email`).
8. **05 // Technical Writing (`Blog.tsx` & `ArticleModal.tsx`):** Featured 3-column article grid + topics summary card covering 6 engineering posts.
9. **Engineering Philosophy (`Quote.tsx`):** Centered `Instrument Serif` quote block.
10. **Footer & FAB (`App.tsx`):** Obsidian footer with navigation links + floating green WhatsApp button (`#25D366`).

---

## 5. Admin Dashboard (`/dashboard`) Capabilities

- **Full-Width Layout:** Sidebar (`w-64`, collapsible drawer on mobile) + full-width fluid workspace (`flex-1 w-full`).
- **Tabs (`Overview`, `Inquiries`, `Reviews`, `Users`, `Activity`):**
  - **Overview:** Quick Create bar (`New Inquiry`, `New Review`, `New User`, `New Log`), 4 KPI cards (`Inquiries`, `Client Reviews`, `Admin Users`, `Portfolio Assets`), and 3 recent-activity panels with inline Edit, Delete, and Select All / Bulk Delete.
  - **Inquiries:** Search, status filter (`All`, `New`, `Replied`, `Archived`), quick status actions, Create/Edit modal, single & bulk delete.
  - **Reviews:** Search, status filter (`All`, `Pending`, `Approved`, `Rejected`), 1-click `Approve` / `Reject` / `Move to Pending`, Create/Edit modal (including 1–5 star selector), single & bulk delete.
  - **Users:** Search, role filter (`All`, `Admin`, `Member`), Create/Edit modal (with optional password reset and self-protection guards against self-demotion/self-deactivation/self-deletion), `Enable/Disable`, single & bulk delete.
  - **Activity:** Search, event status filter (`All`, `Signed In`, `Created`, `Failed`, `Signed Out`), Create/Edit log modal, single & bulk delete.

---

## 6. MySQL Database & REST API Reference

### Database Schema (`database/schema.sql` · DB: `crons_portfolio`)
1. **`users`:** `id`, `full_name`, `username` (unique), `email` (unique), `password_hash` (`scrypt$<salt>$<hash>`), `role` (`'admin' | 'member'`), `is_active`, `last_login_at`, `created_at`, `updated_at`
2. **`login_logs`:** `id`, `user_id` (FK -> `users.id` `ON DELETE SET NULL`), `identifier`, `status` (`'success' | 'failed' | 'registered' | 'logout'`), `ip_address`, `user_agent`, `created_at`
3. **`inquiries`:** `id`, `name`, `phone`, `email`, `subject`, `message`, `status` (`'new' | 'replied' | 'archived'`), `created_at`
4. **`reviews`:** `id`, `name`, `role`, `company`, `rating` (`1`–`5`), `stack_tags`, `quote`, `status` (`'pending' | 'approved' | 'rejected'`), `created_at`, `reviewed_at`

### API Endpoints (`server/index.ts`)
- **Public:**
  - `GET /api/health` — Live MySQL health check (`SELECT 1`)
  - `POST /api/inquiries` — Submit contact form inquiry
  - `GET /api/reviews` — Fetch approved reviews
  - `POST /api/reviews` — Submit review (saved as `pending`)
  - `POST /api/auth/login` — Authenticate with email/username + password, issue HS256 JWT (`24h` or `7d`)
  - `GET /api/auth/me` — Verify Bearer JWT and return active user + recent logs
  - `POST /api/auth/logout` — Record logout audit event
- **Admin (`requireAuth` + `requireAdmin`):**
  - `GET /api/admin/overview` — Aggregated counts, users, inquiries, reviews, and recent logs
  - `POST /api/admin/inquiries`, `PATCH /api/admin/inquiries/:id`, `DELETE /api/admin/inquiries/:id`, `POST /api/admin/inquiries/bulk-delete`
  - `POST /api/admin/reviews`, `PATCH /api/admin/reviews/:id`, `DELETE /api/admin/reviews/:id`, `POST /api/admin/reviews/bulk-delete`
  - `POST /api/admin/users`, `PATCH /api/admin/users/:id`, `DELETE /api/admin/users/:id`, `POST /api/admin/users/bulk-delete`
  - `POST /api/admin/logs`, `PATCH /api/admin/logs/:id`, `DELETE /api/admin/logs/:id`, `POST /api/admin/logs/bulk-delete`

---

## 7. Project Structure & Scripts

```text
├── database/
│   └── schema.sql            # MySQL schema (users, login_logs, inquiries, reviews)
├── public/
│   ├── docs/                 # Docs screenshots
│   ├── favicon/              # Crons favicon suite & site.webmanifest
│   ├── images/               # Portraits & project preview images
│   ├── logo/                 # Crons light & dark SVG/PNG assets
│   └── skills/skills.pdf     # Resume / Skills PDF
├── scripts/
│   └── dev.ts                # Unified dev runner (node --watch server/index.ts + Vite)
├── server/
│   ├── types.ts              # Shared backend & MySQL row interfaces
│   ├── config.ts             # Env & DB config loader
│   ├── db.ts                 # Lazy MySQL pool, auto-schema init & admin seed
│   ├── security.ts           # scrypt password hashing & HMAC-SHA256 JWT
│   └── index.ts              # Express REST API + optional static dist server
├── src/
│   ├── types/index.ts        # Shared frontend, portfolio & admin CRUD interfaces
│   ├── components/           # Typed TSX sections, pages, modals, CronsLogo & AdminDashboard
│   ├── context/              # ThemeProvider.tsx + AuthProvider.tsx contexts & hooks (.ts)
│   ├── data/portfolioData.ts # Typed profile, projects, RS Computers client, blog posts
│   ├── App.tsx               # Router & layout shell
│   ├── index.css             # Astryx CSS layers, token overrides, grid/dot utilities
│   ├── main.tsx              # Root mount with ThemeProvider, AuthProvider, BrowserRouter
│   └── vite-env.d.ts         # Vite client type ambient reference
├── .env.example              # Environment template (PORT, AUTH_SECRET, DB_*)
├── package.json              # Scripts & TypeScript toolchain
├── tailwind.config.ts        # Typed Tailwind configuration
├── tsconfig.json             # Solution TypeScript config
├── tsconfig.app.json         # Strict browser/React TypeScript config
├── tsconfig.node.json        # NodeNext / erasable TS config for Node 24
└── vite.config.ts            # Vite config with /api -> http://localhost:4000 proxy
```

### NPM Commands
- `npm run dev` — Starts both `node --watch server/index.ts` (`:4000`) and Vite (`:5173` with `/api` proxy)
- `npm run dev:client` — Starts Vite frontend only
- `npm run dev:server` — Starts Express/MySQL API with `--watch`
- `npm run typecheck` — Runs strict TypeScript checks across `tsconfig.app.json` & `tsconfig.node.json`
- `npm run lint` — Runs `oxlint` across `src/`
- `npm run build` — Builds optimized production bundle into `dist/`
- `npm start` — Runs production Express server serving `dist/` + `/api` (`--serve`)
