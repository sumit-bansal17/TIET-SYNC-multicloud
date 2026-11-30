# TIET-Sync test plan

## Introduction

TIET-Sync connects students and professors through scheduled consultations. The highest-risk outcomes are a double-booked period, exposure of a student's private records or attachments, lost meeting history, and an unauthorized administrative change.

## Scope

- Student account registration, login, faculty and classroom discovery, personal timetable and workspace, consultation requests, notification inbox, and dashboard.
- Professor account access, timetable and availability, incoming requests, accept/decline/propose decisions, academic resources, and dashboard.
- Administrator account access, management of students, professors, classrooms and departments, timetable oversight, all requests, and audit entries.
- Input boundaries, ownership, concurrency, browser flows, dependency advisories, accessibility, and a localhost performance baseline.
- Out of scope for the local execution is production infrastructure, live delivery services, real cloud buckets, deployed PostgreSQL behavior, and cross-browser testing beyond Chromium. The product contract gaps are tracked in [the defect log](BUGS_FOUND.md).

## System under test

React 18, React Router and Vite serve the frontend from `src/`. Express 5 and TypeScript serve the API from `server/src/`. Prisma 6 uses SQLite for development and a separate PostgreSQL schema for deployment. The active API verifies bcrypt passwords, issues signed seven-day JWTs, and accepts an HttpOnly cookie or bearer token. The middleware reloads the user and role on protected calls. Logout clears the browser cookie and the client removes its local session.

Requests require a reason, valid dates and periods, and a conflict check against class schedules, blocked days and accepted professor bookings. The implemented timetable has 13 fixed 50-minute periods. Students manage their own requests. The addressed professor makes decisions, and administrators have explicitly authorized access. Attachments use an allowlist and a 10 MiB per-file limit. Workspace storage has a separate 20 MiB per-user quota.

## Strategy and environment

| Level | Approach | Tools |
| --- | --- | --- |
| Unit | Exercise the status matrix, conflict logic, date boundaries, audit and notification writes, password checks, file keys and storage adapters. | Vitest, mocked Prisma and cloud SDKs |
| Integration and API | Exercise the Express middleware and routes through loopback HTTP. Verify status, response and persisted state. | Supertest, Prisma, in-memory SQLite |
| Component | Mount the React application with mocked HTTP responses. Drive forms and assert visible feedback and role navigation. | Vitest, jsdom, React Testing Library, MSW |
| System | Use a production frontend build and the real Express API through Chromium. Reset the fixture database between scenarios. | Playwright |
| Non-functional | Benchmark concurrent directory, login and availability requests. Scan rendered pages and check dependency advisories. | autocannon, axe-core, npm audit |

The suite uses Node.js 22 in CI. The local development ports are 3000 and 5050. The browser suite binds its own frontend and API to loopback ports 13000 and 15050, with server reuse disabled. API tests use ephemeral listeners. The fixture clock is 2026-11-15 12:00 UTC and the default appointment date is Monday, 2026-11-16. Each backend test file creates a fresh in-memory SQLite schema generated from the Prisma schema. API cases reset rows between tests. Uploads use isolated temporary storage. Cloud SDK operations are stubbed in driver tests. No email delivery code was found. MSW rejects unhandled frontend HTTP requests and the browser blocks cross-origin requests. Dependency installation, browser installation and the requested advisory audit are setup and reporting operations that contact their registries.

## Entry and exit criteria

**Entry.** Dependencies and Chromium are installed, Prisma's SQLite client can be generated, the fixture schema initializes, and the test ports are available.

**Exit.** Unit, integration, API and component cases pass. All nine system scenarios pass. Coverage reaches 80% line coverage in backend services and utilities and 70% overall, or the report quantifies the gap. Critical business defects are fixed or documented with a reproducer. Performance, audit and accessibility findings are recorded with their run evidence.

## Responsibilities and schedule

| Stage | Responsibility | Timing |
| --- | --- | --- |
| Review routes, scheduling rules and fixtures | Project developer | Before writing or extending cases |
| Run static checks and functional regression | Project developer and CI | Every push and pull request |
| Review browser traces and audit/axe findings | Project developer and QA reviewer | On failure or when release evidence is collected |
| Review requirement gaps and report evidence | Project team and course reviewer | Before submission |

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Tests mutate local user data | Require the in-memory URL and independently assert that SQLite reports an empty filename. Reset fixture data only. |
| Tests interact with a live service | Keep fixtures on loopback, reject unhandled MSW requests, block browser egress and stub cloud SDKs. |
| Time-sensitive failures | Fix the test clock and set browser and server time zones to UTC. |
| Double booking under concurrency | Send two accept calls in parallel and require one success, one conflict, and one accepted database row. |
| False confidence from SQLite | Treat PostgreSQL concurrency as a documented deployment verification gap. |
| Missing accessibility findings | Preserve axe rule IDs and affected targets. Report findings as observations rather than treating a completed scan as conformance. |
| Misleading load figures | Publish workload, timing, concurrency, cap, request counts and local runtime context. |

## Active route inventory

Routes below are relative to each mount. The compatibility aliases are included because the React client still uses several of them.

| Mount | Methods and paths |
| --- | --- |
| `/api/admin` | `GET /students`, `POST /students`, `PUT /students/:id`, `PATCH /students/:id`, `DELETE /students/:id`, `POST /students/import`, `POST /students/:id/reset-password`, `GET /professors`, `POST /professors`, `PUT /professors/:id`, `PATCH /professors/:id`, `DELETE /professors/:id`, `GET /classrooms`, `POST /classrooms`, `PUT /classrooms/:id`, `PATCH /classrooms/:id`, `DELETE /classrooms/:id`, `GET /departments`, `POST /departments`, `PUT /departments/:id`, `PATCH /departments/:id`, `DELETE /departments/:id`, `GET /requests`, `PATCH /requests/:id/override-cancel`, `GET /timetables/:userId`, `PUT /timetables/:userId`, `GET /audit-logs`, `POST /system/reset` |
| `/api/auth` | `POST /register`, `POST /login`, `POST /logout`, `GET /me`, `PATCH /change-password` |
| `/api/classrooms` | `GET /`, `GET /:id`, `POST /`, `DELETE /:id` |
| `/api/dashboard` | `GET /student`, `GET /professor`, `GET /admin` |
| `/api/notifications` | `GET /`, `GET /:userId`, `PATCH /:id/read`, `POST /read-all`, `POST /:userId/read-all` |
| `/api/professors` | `GET /`, `GET /:id/availability`, `PATCH /me`, `GET /:id` |
| `/api/requests` | `GET /check-conflict`, `GET /`, `GET /mine`, `GET /incoming`, `POST /`, `PATCH /:id/accept`, `PATCH /:id/reject`, `PATCH /:id/suggest-time`, `PATCH /:id/respond-reschedule`, `PATCH /:id/reschedule`, `PATCH /:id/cancel`, `GET /:id/attachment`, `PATCH /:id` |
| `/api/resources` | `GET /`, `POST /`, `DELETE /:id` |
| `/api/timetable` | `GET /me`, `PUT /me/cell`, `DELETE /me/cell/:id`, `POST /me/import`, `GET /professors/:id/timetable`, `GET /professors/:id/availability`, `POST /office-hours`, `PUT /office-hours/:id`, `DELETE /office-hours/:id`, `POST /blocked-dates`, `PUT /blocked-dates/:id`, `DELETE /blocked-dates/:id`, `GET /timetables/:ownerId`, `POST /timetables/entry`, `DELETE /timetables/entry/:id`, `POST /timetables/bulk` |
| `/api/workspace` | `GET /storage-used`, `POST /:ownerId/tasks`, `PATCH /tasks/:id`, `DELETE /tasks/:id`, `POST /:ownerId/notes`, `PATCH /notes/:id`, `DELETE /notes/:id`, `POST /:ownerId/links`, `DELETE /links/:id`, `POST /:ownerId/files`, `DELETE /files/:id`, `GET /files/:id/download`, `GET /notes`, `POST /notes`, `GET /tasks`, `POST /tasks`, `GET /links`, `POST /links`, `GET /files`, `POST /files`, `GET /:ownerId` |
| `/api` | `GET /health`, `GET /ready` |
| `/api` compatibility | Timetable, workspace and admin routes also mount here. `GET /students` has a dedicated professor/admin read allowance. The canonical `/api/admin/students` route is admin-only. |
| `/` | `GET /`, `GET /docs`, `GET /openapi.json` |
