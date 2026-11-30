# Testing

TIET-Sync was tested across student, professor, and administrator workflows. The test design prioritised scheduling correctness, access to private records, preservation of meeting history, and the academic timetable.

## Approach

Vitest unit tests isolated timetable rules, state transitions, validation and persistence helpers. Supertest integration and API cases exercised Express authentication, middleware and route behavior against reset in-memory SQLite fixtures. React Testing Library exercised form and navigation behavior with MSW-controlled responses. Playwright ran the real frontend and backend in Chromium with a seeded database and fixed clock. The same tests act as regression checks on each push and pull request. Autocannon recorded local performance, npm audit checked dependencies, and Playwright with axe-core assessed accessibility.

## Representative cases

| Case | Scenario | Expected behavior |
| --- | --- | --- |
| TC-REQ-025 | prevents double booking (parallel true) | One 200, one 409 and one accepted database row. |
| TC-WS-005 | exact 20 MiB payload quota excludes multipart overhead | 201 at the exact limit and 400 above it. Storage remains at 100%. |
| TC-UI-009 | booking requires a reason and disables busy periods | The visible controls, text, navigation or outbound payload matches the case. |
| E2E-04 | Professor proposes another time and the student agrees | RESCHEDULE_PROPOSED changes to PENDING at the proposed time. |
| E2E-08 | Direct URLs redirect to the authorized role dashboard | Redirects to sign-in or the correct role dashboard. |

## Results

| Level | Total | Pass | Fail | Skipped |
| --- | --- | --- | --- | --- |
| Unit | 51 | 51 | 0 | 0 |
| Integration | 2 | 2 | 0 | 0 |
| API | 123 | 123 | 0 | 0 |
| Frontend | 17 | 17 | 0 | 0 |
| E2E | 9 | 9 | 0 | 0 |
| Accessibility | 4 | 4 | 0 | 0 |
| Total | 206 | 206 | 0 | 0 |

| Scope | Lines | Statements | Functions | Branches |
| --- | --- | --- | --- | --- |
| Backend | 73.89% | 71.75% | 76.06% | 56.26% |
| Backend services and utilities | 94.71% | 94.48% | 91.11% | 75.32% |
| Frontend | 43.89% | 42.36% | 26.57% | 41.41% |
| Combined, weighted by instrumented items | 61.61% | 59.20% | 41.50% | 50.81% |

- The 80% backend services/utilities line target was met.
- The combined suite missed the 70% line target. Frontend coverage is the largest gap. Uncovered areas include signup variants, classroom navigation, calendar rendering, workspace widgets, and several admin table branches. Browser runs supplement behavioral evidence and do not feed V8 coverage.

Autocannon recorded 750 request attempts across the three endpoints. The observed p95 values were 539.36 ms for professor directory, 536.77 ms for student login, 540.41 ms for professor availability. Error rates by workload were 0.00%, 0.00%, 0.00%.

Fixed 18 logged defects. The [defect log](BUGS_FOUND.md) records the reproduction steps and open items.

The 30-minute office-hour requirement differs from the fixed-period scheduling contract. The [execution report](TEST_REPORT.md) records accessibility violations, dependency advisories, and measurement limitations.

## Screenshots to capture

1. Backend and frontend HTML coverage summaries after running `npm run test:coverage`.
2. Playwright HTML summary showing the nine scenarios and four accessibility audits. Open it with `npm exec playwright show-report`.
3. The final `npm test` terminal summary. Capture the load table from `npm run test:load` if performance evidence is required.
