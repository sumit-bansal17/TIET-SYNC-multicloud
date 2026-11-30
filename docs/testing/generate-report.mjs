import { readFile, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const [backend, frontend, browser, backendCoverage, frontendCoverage, load, audit, bugs] = await Promise.all([
  readJson('test-results/backend-vitest.json'),
  readJson('test-results/frontend-vitest.json'),
  readJson('test-results/e2e.json'),
  readJson('coverage/backend/coverage-summary.json'),
  readJson('coverage/frontend/coverage-summary.json'),
  readJson('test-results/load.json'),
  readJson('test-results/npm-audit.json'),
  readFile('docs/testing/BUGS_FOUND.md', 'utf8'),
]);
if (!audit.metadata?.vulnerabilities) throw new Error('Run a successful advisory lookup before generating the report.');

const sections = {
  ADMIN: ['Administration', 'Admin-only management', 'Active admin, professor and student fixtures', 'Seed accounts, classrooms, departments and request history as required', 'Send the named admin HTTP request with the specified roles and payloads', 'The status and response reflect access and the requested operation. Verify side effects where asserted.'],
  AUTH: ['Authentication', 'Account validation and sessions', 'Seeded role accounts and fixed clock', 'Fixture accounts, institutional email or invalid credentials as named', 'Call the named auth operation and inspect response and cookie', 'Account/session data or a structured auth/validation error matches the case. Responses omit password hashes.'],
  CONFLICT: ['Scheduling', 'Validate prospective periods', 'Mocked Prisma and fixed clocks', '2026-11-16, 08:00, adjacent periods and a student class', 'Call checkMeetingConflict with the named date and period', 'Report the named conflict and permit the adjacent available period.'],
  DASH: ['Dashboard', 'Role-specific summaries', 'Fixture accounts and one pending request', 'Student, professor and admin dashboard paths', 'Call the dashboard with the role token, no token and wrong role', '200 with the scoped summary, 401 without a token and 403 for the wrong role.'],
  DIR: ['Directories', 'Discover faculty and classrooms', 'Two faculty members and two classrooms', 'Ada and Zoe Faculty, Zeta Lab and Alpha Hall', 'Send the named query and compare returned IDs or error', 'Results match the requested filter, sort, record or authorization state.'],
  INT: ['Integrated workflows', 'Persist data across route groups', 'Reset database with all three role accounts', 'Fixture meeting or Monday CSV timetable', 'Perform the workflow and read its effects through related routes', 'Role views, conflicts, notifications and audit state agree with the originating operation.'],
  NOTIF: ['Notifications', 'Unread state and owner privacy', 'Seed unread notification rows', 'Student notices and a peer token', 'List the inbox and exercise individual and bulk read operations', 'Only owners can read or mark notices. Unread flags update for the requested items.'],
  OPS: ['Operations', 'Process and database health', 'Initialized test application and schema', 'Fixed UTC clock and loopback app', 'Get /api/health and /api/ready', 'Both return 200 with the fixed timestamp and readiness confirms database connectivity.'],
  REQ: ['Meetings', 'Consultation request lifecycle', 'Fixture roles, faculty and fixed clock', '2026-11-16, Ada Faculty, 8:00–8:50, consultation reason or targeted variant', 'Create or seed the request and perform the named HTTP action', 'Expected status and response body, with request persistence or rejection as specified.'],
  RES: ['Academic resources', 'Publish, search and remove owned resources', 'Professor, peer professor and student accounts', 'Study guide with a fixture URL', 'Check unauthorized and invalid creation, then publish, search and delete', 'Only entitled accounts can publish or remove the matching resource.'],
  SEC: ['Security', 'Defensive API controls', 'Local Express API and fixed clock', 'Synthetic inputs and sessions', 'Exercise the named defensive condition and inspect HTTP response', 'Return structured errors and headers without exposing internal diagnostics.'],
  SLOT: ['Availability', 'Academic slot boundaries and busy grids', 'Mocked professor schedule and bookings', 'Fixed academic periods, Monday and weekend dates', 'Compute the weekday or availability using the case fixture', 'Returned periods and busy reasons match the calendar and fixture schedule.'],
  STOR: ['Storage', 'Sanitized and isolated storage drivers', 'Temporary directory or mocked AWS/GCS client', 'Fixture PDF bytes and original name with spaces and punctuation', 'Write and read fixture bytes, then validate the key and deletion as applicable', 'Saved bytes, metadata, private key and SDK calls match the fixture without an external request.'],
  TIME: ['Timetables', 'Personal timetable and faculty hours', 'Seeded student and professor profiles', 'Monday cell, fixture CSV or blocked date', 'Call the specified timetable route and verify persistence or denial', 'Timetable response and database rows match the operation and owner policy.'],
  TRANS: ['Meeting states', 'Allowed status transitions', 'Pure status transition helper', 'Ordered pair of request statuses', 'Call assertTransition with the source and destination statuses', 'Allow only the six documented state changes. Reject every other pair with a conflict error.'],
  UI: ['React portals', 'Visible inputs, messages and navigation', 'React app in jsdom with MSW fixtures', 'Fixture users, directory data and per-test responses', 'Perform the described interaction with React Testing Library', 'The visible controls, text, navigation or outbound payload matches the case.'],
  UTIL: ['Backend helpers', 'Passwords, sessions, notifications and auditing', 'Libraries and mocked persistence', 'Fixture password, JWT claims or event metadata', 'Call the helper and inspect comparison output or persistence call', 'Password acceptance, signed session behavior or persisted event data matches the contract.'],
  VAL: ['Validation', 'Calendar date and slot shape', 'Pure input validators', 'Date or academic period shown in case title', 'Pass the named value to the validator', 'Return the boolean recorded in the expected validation case.'],
  WS: ['Workspace', 'Owned records and storage quota', 'Isolated accounts and temporary uploads', 'Fixture note, task, link or PDF', 'Create, read, modify or remove the item and check ownership or quota as specified', 'Permitted operations update the correct record. Denied operations leave fixture data intact.'],
  A11Y: ['Accessibility', 'WCAG 2.0 and 2.1 A/AA scan', 'Chromium with a fresh test database', 'Student login or role dashboard named in the case', 'Open the page and run axe-core after the heading renders', 'Axe completes and records violations as an attachment.'],
  E2E: ['System workflows', 'End-to-end role journeys', 'Chromium and a real API with reset fixture data', 'Fixture accounts and pending or competing requests as specified', 'Perform the scenario from the browser against the seeded API', 'The user-visible workflow reaches the expected state.'],
};

const details = {
  'TC-AUTH-001': ['new@thapar.edu, Fixture!123, roll NEW1', 'POST /api/auth/register and inspect token, user and cookie', '201, student role and HttpOnly cookie. No passwordHash.'],
  'TC-AUTH-002': ['new@example.com', 'POST valid registration with a non-institutional email', '400 and a validation error.'],
  'TC-AUTH-003': ['Password short', 'POST valid registration with a five-character password', '400 and a validation error.'],
  'TC-AUTH-004': ['SAM@THAPAR.EDU duplicate', 'POST registration with the existing email in uppercase', '409 and a duplicate email error.'],
  'TC-AUTH-005': ['role ADMIN', 'POST public registration with a privileged role', '400 and a role validation error.'],
  'TC-AUTH-006': ['new@thapar.edu.example.com', 'POST registration with a different domain containing the institutional name', '400 and an institutional domain validation error.'],
  'TC-AUTH-013': ['Local test session cookie', 'POST /api/auth/logout and inspect the cookie header', '200, success true and the cookie cleared.'],
  'TC-AUTH-018': ['Fixture!123 and Updated!123', 'Change password, retry the old password, then log in with the new password', '200 for change, 401 for old password and 200 for new password.'],
  'TC-CONFLICT-001': ['2026-11-16 at 08:00 UTC', 'Check the prior day, the 08:00 period and the 08:50 period', 'Prior day and elapsed start are rejected. The next period is available.'],
  'TC-CONFLICT-002': ['Student has Statistics in the first Monday period', 'Check the first and immediately adjacent period', 'First period reports STUDENT_CLASS_CONFLICT. Adjacent period is available.'],
  'TC-REQ-001': ['Sam Student, Ada Faculty, 2026-11-16, first period', 'POST /api/requests and query the notification and audit tables', '201 PENDING, professor receives New Meeting Request, audit contains REQUEST_SUBMITTED.'],
  'TC-REQ-010': ['project draft.pdf, participant, admin and peer tokens', 'Upload a PDF, download using each authorized role, then try a peer and direct storage URL', '201, matching PDF bytes for authorized users, 403 for peer and 404 for storage URL.'],
  'TC-REQ-012': ['10 MiB + 1 byte PDF', 'Upload the PDF as a meeting attachment', '413 and structured error.'],
  'TC-REQ-013': ['Pending meeting, 8:50–9:40 new period', 'Reschedule as owner, inspect persisted response times, then cancel', '200 PENDING with updated times, then 200 CANCELLED.'],
  'TC-REQ-023': ['Existing CANCELLED request', 'Call the professor accept action', '409 invalid transition and unchanged status.'],
  'TC-REQ-024': ['Two pending requests for the same professor/date/period', 'Accept first request and then accept the other', '200 and 409. Exactly one accepted row.'],
  'TC-REQ-025': ['Two pending requests for the same professor/date/period', 'Send both acceptance calls using Promise.all', 'One 200, one 409 and one accepted database row.'],
  'TC-REQ-026': ['A proposed period accepted for another student', 'Propose a time, seed the competing booking, then agree as the student', '409 and original status remains RESCHEDULE_PROPOSED.'],
  'TC-REQ-027': ['The string false, then boolean true', 'Send invalid and valid responses and read professor inbox and audit', '400 for the string. Agreement records a notification and audit entry.'],
  'TC-WS-005': ['20 MiB total with exactly one PDF of remaining capacity', 'Fill the remaining byte quota and retry the same upload', '201 at the exact limit and 400 above it. Storage remains at 100%.'],
  'TC-SEC-002': ['JSON payload exceeding 15 MiB', 'Send the payload to /api/auth/register', '413 and a JSON body with the size error.'],
  'TC-SEC-003': ['text/plain login payload', 'POST to /api/auth/login with the unsupported content type', '400 and a JSON validation error.'],
  'TC-SEC-005': ['31 invalid login requests with a fixture IP', 'Enable the production rate-limiter branch and repeat login', 'First 30 return validation errors. Request 31 returns 429.'],
  'TC-SEC-006': ['Mock readiness query exception in production mode', 'GET /api/ready and inspect the JSON body', '503 with a generic database-unavailable message.'],
  'E2E-01': ['Student, Ada, free Monday period, outline.pdf', 'Sign in, open faculty booking, fill date and reason, attach PDF, submit, then open My Requests', 'PENDING card and authenticated PDF download.'],
  'E2E-02': ['Seeded pending request', 'Sign in as professor and accept. Sign in as student, open notification bell and My Requests', 'Meeting Accepted notice and ACCEPTED card.'],
  'E2E-03': ['Pending request and faculty seminar remark', 'Reject as professor, then open the same request as student', 'REJECTED and the entered remark are visible.'],
  'E2E-04': ['Pending request and 8:50–9:40 proposal', 'Suggest alternate time as professor, then agree as student', 'RESCHEDULE_PROPOSED changes to PENDING at the proposed time.'],
  'E2E-05': ['Two pending requests for one period', 'Accept one and then attempt to accept the other', 'Second action shows booking conflict. One request is still pending.'],
  'E2E-06': ['Taylor Testing faculty record', 'Add as admin, view as student, remove as admin, and check the directory again', 'Faculty appears after addition and disappears after removal.'],
  'E2E-07': ['CSV with Monday period 0 class', 'Import the CSV and open the faculty booking form', 'The occupied period is disabled, a warning is visible, and a free period can be chosen.'],
  'E2E-08': ['Anonymous, student, professor and admin sessions', 'Navigate directly to restricted URLs for each session', 'Redirects to sign-in or the correct role dashboard.'],
  'E2E-09': ['375 × 812 pixel viewport and fixture student', 'Open login, sign in, and measure document width on each page', 'Login and dashboard fit the viewport without horizontal overflow.'],
};

function vitestCases(report) {
  return report.testResults.flatMap((suite) => suite.assertionResults.map((test) => ({
    title: test.title, file: relative(process.cwd(), suite.name),
    status: test.status === 'passed' ? 'Pass' : test.status === 'failed' ? 'Fail' : 'Skipped',
    error: test.failureMessages?.[0],
  })));
}

function playwrightCases(suites) {
  return suites.flatMap((suite) => [
    ...(suite.specs || []).flatMap((spec) => spec.tests.map((test) => ({
      title: spec.title, file: 'e2e/' + spec.file,
      status: test.status === 'skipped' ? 'Skipped' : test.status === 'unexpected' ? 'Fail' : 'Pass',
      flaky: test.status === 'flaky',
      error: test.results.at(-1)?.errors?.[0]?.message,
      attachments: test.results.at(-1)?.attachments || [],
    }))),
    ...playwrightCases(suite.suites || []),
  ]);
}

const cases = [...vitestCases(backend), ...vitestCases(frontend), ...playwrightCases(browser.suites)].map((test) => {
  const match = /^(E2E-\d+|TC-[A-Z0-9]+-\d+)\s+(.+)$/.exec(test.title);
  if (!match) throw new Error(`Test title is missing a stable ID. ${test.title}`);
  const [, id, description] = match;
  const prefix = id.startsWith('E2E') ? 'E2E' : id.split('-')[1];
  const [module, requirement, preconditions, baseData, baseSteps, baseExpected] = sections[prefix];
  const type = test.file.startsWith('backend/tests/unit/') ? 'Unit'
    : test.file.startsWith('backend/tests/integration/') ? 'Integration'
      : test.file.startsWith('backend/tests/api/') ? 'API' : prefix === 'UI' ? 'Frontend'
        : prefix === 'A11Y' ? 'Accessibility' : 'E2E';

  let namedDetails = details[id];
  if (prefix === 'TRANS') {
    const [from, to, allowed] = description.match(/\w+/g).filter((word) => word !== 'allowed');
    namedDetails = [`${from} → ${to}`, `Invoke assertTransition with ${from} and ${to}`,
      allowed === 'true' ? 'Transition completes without an error.' : 'Transition throws the invalid status transition error.'];
  }
  if (prefix === 'ADMIN' && description.endsWith('rejects anonymous, student and professor access')) {
    const [method, path] = description.split(' ');
    namedDetails = ['No token, student token, professor token',
      `Call ${method.toUpperCase()} /api/admin/${path} once per authorization state`,
      '401 authentication error without a token. 403 with ADMIN role requirement for both signed-in callers.'];
  }
  if (prefix === 'DIR' && description.startsWith('lists ')) {
    const path = description.split(' ')[1];
    namedDetails = ['Ada Faculty, Zoe Faculty, Zeta Lab and Alpha Hall', `GET /api${path} and check the exact ordered IDs`,
      '200 with fixture IDs selected by the query, and no password hashes in the body.'];
  }
  if (prefix === 'AUTH' && /logs in and reads/.test(description)) {
    namedDetails = ['Seeded role credentials and returned Set-Cookie', 'POST /api/auth/login and GET /api/auth/me with its cookie',
      'Both 200. Returned roles and IDs match, and responses omit passwordHash.'];
  }
  if (prefix === 'AUTH' && description.startsWith('rejects a wrong password')) {
    namedDetails = ['Existing role email and wrong password', 'POST /api/auth/login with incorrect credentials', '401 and invalid email or password.'];
  }
  if (prefix === 'AUTH' && description.endsWith('token')) {
    namedDetails = [description, 'GET /api/auth/me using the named token state', '401 and a structured authentication error.'];
  }

  const [data, steps, expected] = namedDetails || [baseData, baseSteps, baseExpected];
  const evidence = test.status === 'Pass' ? test.flaky ? 'Assertions passed on retry.' : 'All assertions passed.'
    : test.status === 'Fail' ? test.error?.replace(/\x1b\[[0-9;]*m/g, '').split('\n').find(Boolean) || 'Assertion failure.' : 'Runner skipped this case.';
  return {
    ...test, id, description, prefix, type,
    cells: [id, module, requirement, description, preconditions, steps, data, expected, evidence, test.status,
      ['AUTH', 'REQ', 'ADMIN', 'SEC', 'TRANS', 'CONFLICT', 'E2E'].includes(prefix) ? 'High' : 'Medium', type],
  };
}).sort((left, right) => left.id.localeCompare(right.id));

if (new Set(cases.map((test) => test.id)).size !== cases.length) throw new Error('Duplicate test IDs.');
if (cases.length < 60) throw new Error('The case catalog requires at least 60 executed cases.');

const header = ['ID', 'Module', 'Requirement', 'Description', 'Preconditions', 'Test steps', 'Test data', 'Expected result', 'Actual result', 'Status', 'Priority', 'Test type'];
const markdownCell = (value) => String(value ?? '').replaceAll('|', '\\|').replace(/\r?\n/g, ' ');
const mdTable = (head, rows) => [head, head.map(() => '---'), ...rows].map((row) => '| ' + row.map(markdownCell).join(' | ') + ' |').join('\n');
const csvCell = (value) => {
  const content = String(value ?? '');
  return '"' + (/^[=+@-]/.test(content) ? "'" + content : content).replaceAll('"', '""') + '"';
};
const csv = '\ufeff' + [header, ...cases.map((test) => test.cells)].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';

const counts = (subset) => ['Pass', 'Fail', 'Skipped'].map((status) => subset.filter((test) => test.status === status).length);
const levels = ['Unit', 'Integration', 'API', 'Frontend', 'E2E', 'Accessibility'].map((type) => {
  const subset = cases.filter((test) => test.type === type);
  return [type, subset.length, ...counts(subset)];
});
const pass = counts(cases)[0];
const failed = counts(cases)[1];
const skipped = counts(cases)[2];
const flaky = cases.filter((test) => test.flaky).length;
const tally = mdTable(['Level', 'Total', 'Pass', 'Fail', 'Skipped'], [...levels, ['Total', cases.length, pass, failed, skipped]]);

const addMetric = (metrics) => ({
  covered: metrics.reduce((sum, metric) => sum + metric.covered, 0),
  total: metrics.reduce((sum, metric) => sum + metric.total, 0),
});
const pct = ({ covered, total }) => (100 * covered / total).toFixed(2) + '%';
const businessFiles = Object.entries(backendCoverage).filter(([file]) => /\/server\/src\/(services|utils)\//.test(file));
const combined = (metric) => addMetric([backendCoverage.total[metric], frontendCoverage.total[metric]]);
const business = (metric) => addMetric(businessFiles.map(([, file]) => file[metric]));
const metrics = ['lines', 'statements', 'functions', 'branches'];
const coverage = mdTable(['Scope', 'Lines', 'Statements', 'Functions', 'Branches'], [
  ['Backend', ...metrics.map((metric) => pct(backendCoverage.total[metric]))],
  ['Backend services and utilities', ...metrics.map((metric) => pct(business(metric)))],
  ['Frontend', ...metrics.map((metric) => pct(frontendCoverage.total[metric]))],
  ['Combined, weighted by instrumented items', ...metrics.map((metric) => pct(combined(metric)))],
]);
const atLeast = (metric, target) => metric.covered / metric.total >= target / 100;
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(browser.stats.startTime));
const defects = [...bugs.matchAll(/^\| (BUG-\d+) \|[^\n]+\| (Fixed|Open)\b/gm)].map(([, id, status]) => ({ id, status }));
const gaps = [
  atLeast(business('lines'), 80) ? 'The 80% backend services/utilities line target was met.'
    : 'The 80% backend services/utilities line target remains open. The main missing lines are driver failure paths and utility defaults.',
  atLeast(combined('lines'), 70) ? 'The combined suite met the 70% line target.'
    : 'The combined suite missed the 70% line target. Frontend coverage is the largest gap. Uncovered areas include signup variants, classroom navigation, calendar rendering, workspace widgets, and several admin table branches. Browser runs supplement behavioral evidence and do not feed V8 coverage.',
];

const loadTable = mdTable(['Endpoint', 'Connections', 'Duration (s)', 'Attempts', 'Average (ms)', 'p95 (ms)', 'Error rate'], load.map((item) =>
  [`\`${item.method} ${item.path}\``, item.connections, item.durationSeconds, item.attempts, item.averageMs, item.p95Ms, item.errorPercent.toFixed(2) + '%']));
const axe = cases.filter((test) => test.prefix === 'A11Y').flatMap((test) => {
  const result = test.attachments.find((attachment) => attachment.name === 'axe-violations');
  if (!result) return [[test.id, 'Scan attachment missing', '—', '—', '—']];
  const rules = JSON.parse(Buffer.from(result.body, 'base64').toString());
  if (!rules.length) return [[test.id, 'None', '—', 0, '—']];
  return rules.map((rule) => [test.id, rule.id, rule.impact, rule.targets.length, rule.targets.map((target) => '\`' + target.join(' › ') + '\`').join(', ')]);
});
const advisory = audit.metadata.vulnerabilities;
const closing = skipped || failed || flaky
  ? 'Review the incomplete or retried cases before using this run as release evidence.'
  : 'All implemented functional cases and browser scenarios passed on their recorded run.';
const source = 'Generated from the final Vitest and Playwright JSON, V8 coverage summaries, autocannon measurements, and npm audit output.';
const defectsLine = `Fixed ${defects.filter((item) => item.status === 'Fixed').length} logged defects. The [defect log](BUGS_FOUND.md) records the reproduction steps and open items.`;

await Promise.all([
  writeFile('docs/testing/test-cases.csv', csv),
  writeFile('docs/testing/TEST_CASES.md', [
    '# TIET-Sync test cases', '', `Catalog of ${cases.length} tests from the verified run. The same rows are available in [CSV for Excel](test-cases.csv).`,
    '', ...levels.flatMap(([type]) => [`## ${type}`, '', mdTable(header, cases.filter((test) => test.type === type).map((test) => test.cells)), '']),
  ].join('\n')),
  writeFile('docs/testing/TEST_REPORT.md', [
    '# TIET-Sync test execution report', '', `${source} Browser run started ${date} IST.`, '',
    '## Automated results', '', tally, '', `Playwright cases that passed on retry: ${flaky}.`, '',
    '## Coverage', '', coverage, '', ...gaps.map((gap) => '- ' + gap), '',
    '## Local load benchmark', '', 'Autocannon ran three concurrent workloads for about 30 seconds using 50 configured connections in total and a combined target of 25 requests per second. Login used bcrypt cost 10 with the login-specific throttle bypassed in the test environment. The dedicated security test verifies production throttling. This baseline uses localhost and in-memory SQLite.', '', loadTable, '',
    '## Dependency audit', '', `npm audit reported ${advisory.total} affected packages (${advisory.critical} critical, ${advisory.high} high, ${advisory.moderate} moderate, ${advisory.low} low, ${advisory.info} informational).`, '',
    mdTable(['Package', 'Severity', 'Relationship'], Object.entries(audit.vulnerabilities).map(([name, item]) => [name, item.severity, item.isDirect ? 'Direct' : 'Transitive'])), '',
    'HTTP security checks covered authorization, invalid session tokens, size and input handling, Helmet headers, production-branch throttling, and a redacted readiness failure.', '',
    '## Accessibility', '', 'A completed scan is recorded as a passing assessment case. The following violations remain open.', '',
    mdTable(['Case', 'axe rule', 'Impact', 'Nodes', 'Affected targets'], axe), '',
    '## Defects and conclusion', '', defectsLine, '', closing,
    'The 30-minute office-hour contract remains open, PostgreSQL race behavior was outside this fixture environment, and the accessibility and dependency findings remain recorded.', '',
    'HTML coverage is under `coverage/backend/index.html` and `coverage/frontend/index.html`. The Playwright HTML report is `playwright-report/index.html`.', '',
  ].join('\n')),
  writeFile('docs/testing/REPORT_CHAPTER.md', [
    '# Testing', '',
    'TIET-Sync was tested across student, professor, and administrator workflows. The test design prioritised scheduling correctness, access to private records, preservation of meeting history, and the academic timetable.', '',
    '## Approach', '',
    'Vitest unit tests isolated timetable rules, state transitions, validation and persistence helpers. Supertest integration and API cases exercised Express authentication, middleware and route behavior against reset in-memory SQLite fixtures. React Testing Library exercised form and navigation behavior with MSW-controlled responses. Playwright ran the real frontend and backend in Chromium with a seeded database and fixed clock. The same tests act as regression checks on each push and pull request. Autocannon recorded local performance, npm audit checked dependencies, and Playwright with axe-core assessed accessibility.', '',
    '## Representative cases', '',
    mdTable(['Case', 'Scenario', 'Expected behavior'], ['TC-REQ-025', 'TC-WS-005', 'TC-UI-009', 'E2E-04', 'E2E-08'].map((id) => {
      const test = cases.find((item) => item.id === id);
      return [id, test.description, test.cells[7]];
    })), '', '## Results', '', tally, '', coverage, '', ...gaps.map((gap) => '- ' + gap), '',
    `Autocannon recorded ${load.reduce((sum, workload) => sum + workload.attempts, 0)} request attempts across the three endpoints. The observed p95 values were ${load.map((item) => `${item.p95Ms} ms for ${item.name.toLowerCase()}`).join(', ')}. Error rates by workload were ${load.map((item) => item.errorPercent.toFixed(2) + '%').join(', ')}.`, '',
    defectsLine, '', 'The 30-minute office-hour requirement differs from the fixed-period scheduling contract. The [execution report](TEST_REPORT.md) records accessibility violations, dependency advisories, and measurement limitations.', '',
    '## Screenshots to capture', '',
    '1. Backend and frontend HTML coverage summaries after running `npm run test:coverage`.',
    '2. Playwright HTML summary showing the nine scenarios and four accessibility audits. Open it with `npm exec playwright show-report`.',
    '3. The final `npm test` terminal summary. Capture the load table from `npm run test:load` if performance evidence is required.', '',
  ].join('\n')),
]);
console.log(`Generated documentation for ${cases.length} tests (${pass} pass, ${failed} fail, ${skipped} skipped).`);
