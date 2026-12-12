# Gather — Event Ticket Booking

A full-stack event ticket booking application built for the Incubyte assessment using **Node.js, Express, SQLite, React, Vite, and Tailwind CSS**. Discover upcoming events, filter by interests, reserve multiple tickets, and manage your bookings. Administrators can create, update, delete events, and add seats.

![Event discovery](docs/screenshots/discover-desktop.png)

## Quick start

Requirements: **Node.js 22.15+** (with `node:sqlite`), npm, and a modern browser. SQLite is embedded; no separate database server is necessary. Node 22 may print an experimental SQLite warning.

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env`: choose a random `JWT_SECRET` of at least 24 characters and your own `ADMIN_PASSWORD` (8–128 characters). Generate a secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Then:

```powershell
npm run seed
npm run build
npm start
```

Open **http://localhost:3001**. Register a regular account, or sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your `.env`. A fresh local `.env` and seeded database have already been prepared in this workspace; they are intentionally excluded from Git.

On macOS/Linux, use `cp .env.example .env` instead of `Copy-Item`.

### Development

Run these in separate terminals:

```sh
npm run dev
npm run dev:web
```

Open http://localhost:5173. Vite proxies `/api` to port 3001. The production server serves the built SPA and API from the same origin. `PORT` can change the production port; update the Vite proxy if changing the development backend port.

### Seed data

`npm run seed` creates six example events, including a sold-out event. Dates are relative to the day of first seeding. The seed is idempotent for event codes and preserves existing event changes. It creates or promotes the configured admin and resets that account's password to `ADMIN_PASSWORD`; run it deliberately. Public registration always creates a regular user, regardless of any supplied `role`.

## Features and business rules

- Registration and login with salted scrypt password hashes and an eight-hour signed JWT. Every event and booking endpoint requires authentication; admin privileges are checked against the database on each request.
- Search by name, venue, category, date range, and price range. Filters combine. Only future events appear in discovery.
- Unique, case-insensitive event codes on create and update.
- Book a positive whole number of tickets, only before the event begins and only within the remaining inventory.
- SQLite `BEGIN IMMEDIATE` transactions serialize booking/cancellation inventory changes, including across server processes sharing the database. A failed operation rolls back fully.
- Bookings preserve the ticket count, user, event, total price at booking time, timestamp, and confirmed/cancelled status. Monetary values are stored as integer cents; the UI uses INR.
- Only the booking owner can cancel, once, before the event starts. Cancellation restores seats.
- Admin forms cover creating, editing, deleting, and adding seats. Events with any booking history cannot be deleted, preserving records; the API returns a clear 409 response.
- Responsive event cards, sold-out/started button states, quantity and confirmation dialogs, status/error feedback, keyboard focus, and booking history.

## API

All request/response bodies are JSON. Protected requests use `Authorization: Bearer <token>`. Errors have the shape `{ "error": "Human-readable message." }`.

| Method | Path                        | Access        | Purpose                                             |
| ------ | --------------------------- | ------------- | --------------------------------------------------- |
| POST   | `/api/auth/register`        | Public        | `{ name, email, password }`; returns user and token |
| POST   | `/api/auth/login`           | Public        | `{ email, password }`; returns user and token       |
| GET    | `/api/auth/me`              | Signed in     | Current user                                        |
| GET    | `/api/events`               | Signed in     | Upcoming events                                     |
| GET    | `/api/events/search`        | Signed in     | Upcoming events matching filters                    |
| POST   | `/api/events`               | Admin         | Create event                                        |
| PUT    | `/api/events/:id`           | Admin         | Replace event details                               |
| DELETE | `/api/events/:id`           | Admin         | Delete an event with no booking history             |
| POST   | `/api/events/:id/book`      | Signed in     | `{ "tickets": 2 }`                                  |
| POST   | `/api/events/:id/add-seats` | Admin         | `{ "seats": 50 }`                                   |
| GET    | `/api/bookings/me`          | Signed in     | Current user's booking history                      |
| POST   | `/api/bookings/:id/cancel`  | Booking owner | Cancel and restore inventory                        |

Event create/update body:

```json
{
  "code": "JAZZ-001",
  "name": "Evening Jazz",
  "venue": "City Hall",
  "category": "concert",
  "dateTime": "2027-05-20T18:00:00+05:30",
  "ticketPrice": 799,
  "seatsAvailable": 100
}
```

Search query parameters: `name`, `venue`, `category`, `dateFrom`, `dateTo`, `minPrice`, `maxPrice`. Text searches are case-insensitive substrings. API timestamps are normalized to UTC; use ISO timestamps with a timezone for unambiguous instants. Date-only filters in the UI include the entire selected local day.

Status codes: 200 success, 201 creation, 204 deletion, 400 invalid input/business rule, 401 missing/invalid authentication, 403 forbidden, 404 missing resource, 409 duplicate code/email or retained booking history.

## Architecture

```text
src/main.jsx          React SPA: authentication, discovery, bookings, admin dialogs
src/styles.css        Tailwind import/theme and responsive visual styles
server/app.js         Express API, validation, auth, business operations
server/database.js    SQLite schema and transaction helper
server/index.js       Server lifecycle and environment configuration
server/seed.js        Explicit admin provisioning and sample events
test/api.test.js      API integration and business-rule tests
e2e/                  Real-browser user/admin workflows
docs/                 Test report, raw results, screenshots
prompts/              Location for the required unedited chat export
```

SQLite is file-backed at `data/tickets.sqlite` by default. Tests use isolated temporary database files, not an in-memory substitute. Foreign keys and constraints protect stored data. Use a persistent local volume if deploying, including the SQLite WAL files; multiple independent database replicas are not supported.

## Tests

```sh
npm test
npm run test:coverage
npm run build
npm run test:e2e
npm run format:check
```

Browser tests use installed Chrome by default. If Chrome is unavailable, install Playwright Chromium with `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium` before running the tests. `PLAYWRIGHT_CHANNEL=msedge` uses installed Edge. Browser tests launch a separate port 3101 server with an isolated database, seed their own users, and never modify your local development data.

See [the test report](docs/TEST_REPORT.md) and [raw API results](docs/api-test-results.txt). `playwright-report/index.html` is generated locally by the browser suite. Screenshots are refreshed by successful browser tests.

### Development history

Acceptance tests were authored before implementation. Their initial run was blocked by missing dependencies, followed by sandbox restrictions on loopback connections; those environmental failures are not claimed as business-rule red tests. After installation and permission to run local tests, the initial nine tests passed. A separate password-whitespace regression was then written, observed failing with 401 instead of 200, committed as red, and fixed. This history is preserved honestly rather than backfilled as a perfect TDD sequence. AI-assisted commits include a co-author trailer.

## Screenshots

### My bookings

![Booking history](docs/screenshots/my-bookings.png)

### Admin

![Admin event management](docs/screenshots/admin.png)

### Mobile

<img src="docs/screenshots/discover-mobile.png" alt="Event discovery at 390px width" width="390" />

## My AI Usage

**Tool used:** OpenAI Codex. This implementation was generated with substantial AI assistance in this chat, including reading the assessment, designing the schema and UI, writing implementation and tests, debugging, running checks, and preparing documentation. The author should review and understand the code before submission; this README does not claim independent human authorship or human review that has not occurred.

**How it was used:** Codex translated the requirements into acceptance tests, implemented the Express/SQLite backend and React/Tailwind frontend, exercised the API and browser flows, captured screenshots, and identified/fixed password whitespace handling through a failing regression test. Local tools (Node's test runner, Supertest, Playwright, Vite, and SQLite) supplied verification evidence.

**Workflow reflection:** AI accelerated scaffolding and implementation, while explicit acceptance tests exposed edge cases and real browser execution checked whether the UI and API worked together. A passing happy path was insufficient: ownership, duplicate codes, invalid quantities, concurrency, historical pricing, persistence, and cancellation all required separate checks. This is a factual account of this AI-assisted session; add your own reflection after reviewing and extending the project.

**Chat history:** The required complete, unedited chat export is still a submission step. Put the original export for this and any other assessment sessions in `prompts/`. No summary or fabricated transcript has been substituted. Review only for the redactions expressly allowed by the assessment (credentials, personal information, local paths).

## Scope and assumptions

- This is an assessment application, not a payment processor. Booking records prices but does not charge a card or send emails.
- Tokens are stored in tab-scoped session storage. Closing the tab ends that stored session; sign-out clears it. Tokens otherwise expire after eight hours. There is no server-side token revocation or password reset flow.
- Server listens on loopback by default. Internet deployment would additionally need HTTPS, a deployment-specific host/proxy configuration, rate limiting, backups, and operational monitoring.
- Admin edit sets **currently available seats**, not original venue capacity; adding seats increments availability. Cancelled tickets return to the currently available count.
- Discovery/admin lists show upcoming events. Past events remain in the database and their associated booking history.
- Maximum price and per-request seat/ticket quantities are bounded at 1,000,000 to avoid unsafe or unbounded numeric input.

## Submission

1. Review the code and add your own reflection to “My AI Usage”.
2. Add the unedited AI chat export(s) under `prompts/` and commit them. Do not commit `.env`, databases, or credentials.
3. Rerun tests, then provide either a public repository URL or a Git bundle. No repository was published and no assessment was submitted automatically.

```sh
git add prompts README.md
git commit -m "docs: include original assessment chat history"
git bundle create Soumarya-Pal.bundle --all
git bundle verify Soumarya-Pal.bundle
```

A bundle made before adding the transcript is a code handoff, not the final complete assessment submission. Follow your assessment's upload instructions after completing the checklist.
