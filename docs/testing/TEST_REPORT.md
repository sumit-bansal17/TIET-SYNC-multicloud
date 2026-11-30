# TIET-Sync test execution report

Generated from the final Vitest and Playwright JSON, V8 coverage summaries, autocannon measurements, and npm audit output. Browser run started 30 November 2026 at 23:35 IST.

## Automated results

| Level | Total | Pass | Fail | Skipped |
| --- | --- | --- | --- | --- |
| Unit | 51 | 51 | 0 | 0 |
| Integration | 2 | 2 | 0 | 0 |
| API | 123 | 123 | 0 | 0 |
| Frontend | 17 | 17 | 0 | 0 |
| E2E | 9 | 9 | 0 | 0 |
| Accessibility | 4 | 4 | 0 | 0 |
| Total | 206 | 206 | 0 | 0 |

Playwright cases that passed on retry: 0.

## Coverage

| Scope | Lines | Statements | Functions | Branches |
| --- | --- | --- | --- | --- |
| Backend | 73.89% | 71.75% | 76.06% | 56.26% |
| Backend services and utilities | 94.71% | 94.48% | 91.11% | 75.32% |
| Frontend | 43.89% | 42.36% | 26.57% | 41.41% |
| Combined, weighted by instrumented items | 61.61% | 59.20% | 41.50% | 50.81% |

- The 80% backend services/utilities line target was met.
- The combined suite missed the 70% line target. Frontend coverage is the largest gap. Uncovered areas include signup variants, classroom navigation, calendar rendering, workspace widgets, and several admin table branches. Browser runs supplement behavioral evidence and do not feed V8 coverage.

## Local load benchmark

Autocannon ran three concurrent workloads for about 30 seconds using 50 configured connections in total and a combined target of 25 requests per second. Login used bcrypt cost 10 with the login-specific throttle bypassed in the test environment. The dedicated security test verifies production throttling. This baseline uses localhost and in-memory SQLite.

| Endpoint | Connections | Duration (s) | Attempts | Average (ms) | p95 (ms) | Error rate |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /api/professors` | 17 | 30.05 | 270 | 70.19 | 539.36 | 0.00% |
| `POST /api/auth/login` | 16 | 30.05 | 210 | 519.21 | 536.77 | 0.00% |
| `GET /api/professors/professor/availability?date=2026-11-16` | 17 | 30.57 | 270 | 380.23 | 540.41 | 0.00% |

## Dependency audit

npm audit reported 6 affected packages (0 critical, 4 high, 2 moderate, 0 low, 0 informational).

| Package | Severity | Relationship |
| --- | --- | --- |
| @prisma/config | high | Transitive |
| deepmerge-ts | high | Transitive |
| effect | high | Transitive |
| prisma | high | Direct |
| react-router | moderate | Transitive |
| react-router-dom | moderate | Direct |

HTTP security checks covered authorization, invalid session tokens, size and input handling, Helmet headers, production-branch throttling, and a redacted readiness failure.

## Accessibility

A completed scan is recorded as a passing assessment case. The following violations remain open.

| Case | axe rule | Impact | Nodes | Affected targets |
| --- | --- | --- | --- | --- |
| TC-A11Y-001 | label | critical | 2 | `input[type="email"]`, `input[type="password"]` |
| TC-A11Y-002 | color-contrast | serious | 3 | `.mt-1.text-secondary\/60.label-sm`, `.mt-0\.5.text-secondary\/60.label-sm`, `.py-10` |
| TC-A11Y-003 | color-contrast | serious | 2 | `.py-4`, `.py-8` |
| TC-A11Y-004 | color-contrast | serious | 5 | `.p-4.card-academic.border:nth-child(1) > .text-secondary\/60.label-sm.uppercase`, `.p-4.card-academic.border:nth-child(2) > .text-secondary\/60.label-sm.uppercase`, `.p-4.card-academic.border:nth-child(3) > .text-secondary\/60.label-sm.uppercase`, `.p-4.card-academic.border:nth-child(4) > .text-secondary\/60.label-sm.uppercase`, `.text-secondary\/50` |

## Defects and conclusion

Fixed 18 logged defects. The [defect log](BUGS_FOUND.md) records the reproduction steps and open items.

All implemented functional cases and browser scenarios passed on their recorded run.
The 30-minute office-hour contract remains open, PostgreSQL race behavior was outside this fixture environment, and the accessibility and dependency findings remain recorded.

HTML coverage is under `coverage/backend/index.html` and `coverage/frontend/index.html`. The Playwright HTML report is `playwright-report/index.html`.
