# MedCore HMS

MedCore HMS is a multi-hospital management platform. One deployment serves many hospitals: each
hospital's patients, staff and records are kept separate, and every person sees only what their
role allows. It covers the patient journey from registration and appointments through
consultation, prescriptions, laboratory, pharmacy, billing, payments and insurance claims.

|                                 |                                                                       |
| ------------------------------- | --------------------------------------------------------------------- |
| **Live application**            | https://medcore-hms-iyh5.onrender.com                                 |
| **Sign in**                     | https://medcore-hms-iyh5.onrender.com/login                           |
| **Demo guide**                  | [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) · [PDF](docs/DEMO_GUIDE.pdf) |
| **API documentation (Swagger)** | `/api/docs` on the API service                                        |

## Problem statement and objectives

Small and mid-sized hospitals often run registration, records, pharmacy and billing in separate
tools or on paper, so the same patient is entered many times, records are hard to find, and
billing does not match the care given. MedCore HMS aims to:

- keep one record for every step of a hospital visit, from booking to payment;
- give each role (doctor, nurse, receptionist, lab, pharmacy, accounts, administrator) the tools
  for its own work, and nothing more;
- let many hospitals share one platform while keeping their data strictly separate;
- protect clinical data (encrypted notes, audit trail, secure sessions);
- give patients a portal for their own appointments, records, prescriptions, results and bills.

## Main features

- **Platform administration:** a Super Admin onboards hospitals, verifies or suspends them, and
  assigns each a hospital code.
- **Hospital setup:** departments, doctors, staff accounts (invited by email), rooms and beds,
  hospital settings.
- **Authentication:** patient self-registration with a hospital code, email verification,
  password reset, short-lived access tokens with an httpOnly refresh cookie, CSRF protection and
  rate limiting.
- **Appointments:** doctor schedules and availability, booking by reception or by patients,
  check-in, completion and cancellation.
- **Electronic medical records:** encounters, vitals, ICD-10 diagnoses, clinical notes (encrypted
  at rest), corrections with history, file attachments, medical history and allergies.
- **Prescriptions:** prescribing with allergy checks, PDF prescriptions with the doctor's signature.
- **Laboratory:** test catalogue, orders, samples, results and approval by a senior technician,
  PDF reports.
- **Pharmacy:** medicine catalogue, stock batches with an append-only ledger, verification and
  dispensing, low-stock and expiry alerts.
- **Billing:** GST-aware invoices built automatically from consultations, lab tests and dispensed
  medicines; discounts, finalisation with document numbering, void and replacement, late charges.
- **Payments and claims:** cash payments, payment-provider integration (test modes), receipts,
  cash reconciliation, insurance (TPA) claims and settlements.
- **Notifications:** in-app, email and SMS notifications through background queues.
- **Patient portal:** a patient's own appointments, booking, health record, prescriptions, lab
  reports, bills and notifications.
- **Analytics:** hospital dashboards built from the stored records.

## Technology stack

| Layer            | Technology                                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Frontend         | Next.js 15, React 19, TypeScript, Tailwind CSS 4, Radix UI primitives, TanStack Query, Zustand             |
| Backend          | NestJS 11, TypeScript, REST with Swagger, Socket.IO                                                        |
| Database         | PostgreSQL 16 with Prisma 6 (migrations, database-level integrity triggers)                                |
| Queues and cache | Redis with BullMQ (notifications, PDF generation, scheduled jobs), Redis-backed rate limiting and sessions |
| Documents        | PDFKit (prescriptions, lab reports, receipts)                                                              |
| Testing          | Jest and Supertest (API), Vitest and Testing Library (web), Playwright (end to end)                        |
| Tooling          | pnpm workspaces, ESLint, Prettier, GitHub Actions, Docker Compose                                          |
| Hosting          | Render (web and API services), Neon (PostgreSQL), a managed Redis                                          |

## Architecture overview

```text
Browser ──► Next.js frontend (Render)
              │  every /api/* request is forwarded (same-origin proxy, so the
              │  httpOnly session cookie stays first-party)
              ▼
            NestJS API (Render) ──► PostgreSQL (Neon) through Prisma
              │                     every hospital table carries hospitalId;
              │                     queries are scoped to the signed-in user's hospital
              └──────────────────► Redis: BullMQ queues, sessions, rate limits
```

- **Tenancy:** each request carries the user's hospital; data access is filtered by it, and
  cross-hospital references are blocked by composite foreign keys in the database.
- **Authorisation:** every endpoint declares the roles allowed to call it; the full matrix is in
  [docs/permissions-matrix.csv](docs/permissions-matrix.csv).
- **Responses:** every API response uses one envelope, for example
  `{ "success": true, "data": {}, "message": "OK" }`.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/database-schema.md](docs/database-schema.md),
[docs/SECURITY.md](docs/SECURITY.md).

## Repository structure

```text
apps/api          NestJS API (prefix /api, Swagger at /api/docs)
  prisma/         Prisma schema and migrations
  src/modules/    Feature modules (auth, hospitals, appointments, emr, lab, pharmacy, billing, ...)
  src/cli/        Command-line tools (create-super-admin, demo seed, ICD-10 loader)
  test/           Integration tests against PostgreSQL
apps/web          Next.js frontend (staff dashboard and patient portal)
packages/types    API contract types shared by the API and the web app
packages/config   Shared TypeScript configuration
e2e               Playwright end-to-end tests
docker            Local infrastructure (PostgreSQL, Redis, Mailpit)
scripts           Isolated E2E and integration-test database helpers
docs              Requirements, architecture, decisions, test plan and the demo guide
```

## Demo accounts for evaluation

All accounts sign in on the same page, https://medcore-hms-iyh5.onrender.com/login. After
sign-in, the application determines each user's hospital and role and opens the right area: the
staff dashboard for hospital staff, the patient portal for patients.

Every demo account uses one shared password, which is **not** in this repository; it is shared
privately with the evaluator. All people and records are fictional, and the email addresses use
the reserved domain `demo.medcore.example`, which cannot receive email.

**Sunrise Multispeciality Hospital (Demo)**, hospital code `DEMOSUN`, the fully populated hospital:

| Role                                             | Name              | Sign-in email                        |
| ------------------------------------------------ | ----------------- | ------------------------------------ |
| Hospital administrator (evaluator)               | Demo Evaluator    | `evaluator@demo.medcore.example`     |
| Hospital administrator                           | Priya Raman       | `admin@demo.medcore.example`         |
| Doctor (General Medicine)                        | Dr Meera Krishnan | `dr.meera@demo.medcore.example`      |
| Doctor (Paediatrics)                             | Dr Arjun Menon    | `dr.arjun@demo.medcore.example`      |
| Doctor (Cardiology)                              | Dr Kavya Iyer     | `dr.kavya@demo.medcore.example`      |
| Nurse                                            | Sneha Thomas      | `nurse@demo.medcore.example`         |
| Receptionist                                     | Karthik Rao       | `reception@demo.medcore.example`     |
| Laboratory technician (senior; approves results) | Deepa Joseph      | `lab@demo.medcore.example`           |
| Laboratory technician                            | Imran Sheikh      | `lab.assistant@demo.medcore.example` |
| Pharmacist                                       | Anil Kumar        | `pharmacy@demo.medcore.example`      |
| Accounts and billing                             | Neha Kapoor       | `accounts@demo.medcore.example`      |
| Patient (product demo)                           | Ananya Sharma     | `ananya@demo.medcore.example`        |
| Patient                                          | Rahul Verma       | `rahul@demo.medcore.example`         |

**Greenfield Medical Centre (Demo)**, code `DEMOGREEN`, and **CityCare General Hospital (Demo)**,
code `DEMOCITY`, each have a full set of staff accounts and a bookable doctor, with no patients
yet. Their sign-in emails follow one pattern, with `<h>` as `greenfield` or `citycare`:
`admin.<h>@…`, `doctor.<h>@…`, `nurse.<h>@…`, `reception.<h>@…`, `lab.<h>@…`, `pharmacy.<h>@…`
and `accounts.<h>@…` (all at `demo.medcore.example`).

The [demo guide](docs/DEMO_GUIDE.md) ([PDF](docs/DEMO_GUIDE.pdf)) lists every account, what each
one can see, and a suggested 15-minute demonstration.

### Patient portal

Sign in as `ananya@demo.medcore.example`. Ananya Sharma's portal shows her profile, a completed
consultation, a prescription, a lab result, a paid bill, an upcoming appointment and
notifications, all stored in the database and loaded through the API.

To register a new patient, open `/register`, enter a hospital code (for example `DEMOGREEN`),
fill in the details and verify the email address. An unknown code is refused with "No active
hospital uses this code".

### Staff dashboards

Sign in with any staff email above. Each role sees only its own modules: for example, the
receptionist sees appointments, patients and payments; the doctor sees appointments, patient
charts and prescriptions; the lab technician sees orders and samples; the accountant sees
invoices, payments, reconciliation and claims; the administrator sees staff, departments,
doctors, rooms, tax settings and analytics. Staff of one hospital cannot see another hospital's
records.

## Run locally

Prerequisites: Node.js 24 (`.nvmrc`), pnpm 11 (`npm install -g pnpm@11`), Docker Desktop.

```bash
pnpm install
cp .env.example .env          # replace every placeholder; see "Environment variables" below
pnpm infra:up                 # PostgreSQL 16, Redis 7 and Mailpit in Docker
pnpm --filter @medcore/api prisma:generate
pnpm --filter @medcore/api prisma:deploy        # apply the committed migrations
pnpm --filter @medcore/api create-super-admin   # first platform administrator (prompts)
pnpm --filter @medcore/api icd10:load           # ICD-10 codes for diagnoses
pnpm dev                      # API on http://localhost:3001, web on http://localhost:3000
```

Local helpers: mail inbox (verification and reset emails) at http://localhost:8025; development
SMS inbox at http://localhost:3001/api/dev/sms-inbox (never enabled in production); API
documentation at http://localhost:3001/api/docs.

### Environment variables

`.env.example` documents every variable; the real `.env` is git-ignored and must never be
committed. The essentials:

| Variable                                  | Purpose                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                            | PostgreSQL connection string                                                                  |
| `REDIS_URL`                               | Redis connection string                                                                       |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Token signing secrets (at least 256-bit; generate with `openssl rand -hex 32`)                |
| `EMR_ENCRYPTION_KEY`                      | Key for clinical notes at rest; back it up, because encrypted notes cannot be read without it |
| `CORS_ORIGINS`, `WEB_APP_URL`             | The web app's address                                                                         |
| `SMTP_*`, `SMS_PROVIDER`                  | Email and SMS delivery (Mailpit and the development SMS inbox locally)                        |
| `PAYMENT_PROVIDER`                        | `fake` (development test checkout) or `none` (cash only, the production default)              |
| `FILE_STORAGE_DRIVER`                     | `disk` (default) or `database` for hosts whose disk is wiped on every deploy                  |
| `API_INTERNAL_URL` (web)                  | The API address the web server forwards `/api/*` to; needed at build time                     |

The API refuses to start with missing, placeholder or weak secrets.

### Demo data

The demo hospitals and accounts are created by a guarded, idempotent command
(`apps/api/src/cli/seed-demo.ts`):

```bash
DEMO_CONFIRM_DB=<database name> pnpm --filter @medcore/api seed:demo
```

- It refuses production settings, test databases and an unconfirmed database name.
- It never deletes or changes existing rows; running it again creates nothing new and keeps any
  changes made through the application.
- Sunrise's records are created through the real API, so business rules, encryption and audit
  apply as for real users. For a hosted deployment, `DEMO_API_URL` runs this step through the
  deployed API.
- The shared password comes from `DEMO_PASSWORD`, or is generated once and kept in the
  git-ignored `demo-credentials.local.txt`; the full access guide is written to the git-ignored
  `demo-access.local.md`. Neither file is ever committed.

## Testing

| Command                                              | What it runs                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------- |
| `pnpm test`                                          | API unit tests (Jest) and web component tests (Vitest); no services needed |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` | TypeScript, ESLint and Prettier checks                                     |
| `pnpm build`                                         | Production builds of every package                                         |
| `pnpm int:db:prepare` then `pnpm test:int`           | API integration tests against an isolated `medcore_int` database           |
| `pnpm e2e:db:prepare` then `pnpm test:e2e`           | Playwright end-to-end tests against an isolated `medcore_e2e` stack        |

The integration and end-to-end commands use their own databases and never touch the development
database. The test plan and results are recorded in [docs/TEST_PLAN.md](docs/TEST_PLAN.md).

## Known limitations

- The live site runs on free hosting plans: after a period without visitors, the first page can
  take a minute or more to load.
- Online card and UPI payments are not enabled on the live deployment; payments are recorded as
  cash.
- Email and SMS are delivered only when the deployment has a mail and SMS provider configured; the
  demo accounts are already verified and do not need them.
- Greenfield and CityCare have no tax settings yet, so their bills cannot be issued until an
  administrator confirms the tax settings.
- The Sunrise history is dated on the day the demo data was created.

## Documentation

| Document                                                              | Purpose                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------ |
| [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) · [PDF](docs/DEMO_GUIDE.pdf) | Demo hospitals, accounts and a suggested demonstration |
| [docs/PRD.md](docs/PRD.md) and [docs/prd/](docs/prd/)                 | Product requirements                                   |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                          | System architecture                                    |
| [docs/database-schema.md](docs/database-schema.md)                    | Database design                                        |
| [docs/SECURITY.md](docs/SECURITY.md)                                  | Security design                                        |
| [docs/DECISIONS.md](docs/DECISIONS.md)                                | Design decisions and their reasons                     |
| [docs/TEST_PLAN.md](docs/TEST_PLAN.md)                                | Test plan and results                                  |
| [docs/permissions-matrix.csv](docs/permissions-matrix.csv)            | Endpoint-by-role permission matrix                     |
| [docs/implementation-roadmap.md](docs/implementation-roadmap.md)      | Phased implementation plan                             |

## Author

Lahari Gupta
