# Requirements traceability matrix

Case IDs correspond to named tests in [the case catalog](TEST_CASES.md). The two partial rows identify functionality missing from the current application contract.

| Requirement | Role | Test cases | Evidence |
| --- | --- | --- | --- |
| AUTH-01 Institutional signup, uniqueness and password validation | Student, Professor | TC-AUTH-001–006 | API |
| AUTH-02 Sign in, inspect session, sign out and change password | All | TC-AUTH-007–018, TC-UTIL-001, TC-UTIL-004–006, TC-UI-001–005, E2E-01–09 | Unit, API, component, system |
| ACCESS-01 Role-restricted dashboards and routes | All | TC-DASH-001–003, TC-ADMIN-001–028, TC-UI-006, E2E-08 | API, component, system |
| DIR-01 Search, sort and filter faculty and classrooms | Student, Professor | TC-DIR-001–013, TC-UI-007–008, E2E-06 | API, component, system |
| TIME-01 Create, edit, remove and import timetable entries | Student, Professor | TC-TIME-001–007, TC-INT-002, TC-UI-016, E2E-07 | Integration, API, component, system |
| TIME-02 Keep student schedules private and expose professor schedules to authenticated users | Student, Professor | TC-TIME-003–004, TC-INT-002 | Integration, API |
| TIME-03 Fixed-period availability, classes, blocked dates and accepted consultations | Student, Professor | TC-SLOT-001–008, TC-CONFLICT-001–002, TC-DIR-012, TC-TIME-005–006, TC-REQ-008–009, TC-UI-009, E2E-07 | Unit, API, component, system |
| TIME-04 Generate 30-minute booking windows from office hours, including midnight boundaries | Student, Professor | TC-SLOT-004–007 cover the implemented fixed periods. See BUG-016 for the contract gap. | Partial |
| MEET-01 Create a reasoned request for an available period and optionally attach a file | Student | TC-VAL-001–006, TC-REQ-001–012, TC-UI-009–012, E2E-01 | Unit, API, component, system |
| MEET-02 List, reschedule and cancel owned requests | Student | TC-REQ-013, TC-REQ-018, TC-REQ-022, TC-INT-001, TC-UI-012–013 | Integration, API, component |
| MEET-03 Accept, reject or propose a new date as the addressed professor | Professor | TC-TRANS-001–025, TC-REQ-014–021, TC-REQ-023, TC-INT-001, TC-UI-014, E2E-02–04 | Unit, integration, API, component, system |
| MEET-04 Agree to or decline a professor's proposal | Student | TC-REQ-016–017, TC-REQ-026–027, E2E-04 | API, system |
| MEET-05 Reject double booking sequentially and concurrently | Professor | TC-REQ-024–025, E2E-05 | API, system |
| FILE-01 Sanitize keys and authorize meeting attachment download | Student, Professor, Admin | TC-STOR-001–004, TC-REQ-010–012, E2E-01 | Unit, API, system |
| WS-01 Manage workspace notes, tasks, links and files within quota | Student, Professor | TC-WS-001–007 | API. Link and file update are unsupported. See BUG-017. |
| NOTIF-01 View unread entries and mark them read | Student, Professor, Admin | TC-NOTIF-001–002, TC-UTIL-002, TC-UI-015, TC-INT-001, E2E-02 | Unit, integration, API, component, system |
| RES-01 Publish and remove owned resources | Professor, Admin | TC-RES-001 | API |
| ADMIN-01 Manage student and professor accounts while preserving history | Admin | TC-ADMIN-001–012, TC-ADMIN-029–032, TC-ADMIN-036, E2E-06 | API, system |
| ADMIN-02 Manage classrooms and departments | Admin | TC-ADMIN-013–022, TC-ADMIN-033–034, TC-UI-017 | API, component |
| ADMIN-03 View master requests, manage timetables and inspect audit | Admin | TC-ADMIN-023–028, TC-ADMIN-035, TC-ADMIN-037, TC-INT-001, TC-UTIL-003 | Unit, integration, API. Some admin mutation paths have permission coverage only. |
| OPS-01 Health and readiness endpoints | Operator | TC-OPS-001, TC-SEC-004, TC-SEC-006 | API |
| SEC-01 Input, body size, login throttling and sensitive errors | All | TC-SEC-001–007, TC-AUTH-014–017, TC-REQ-010, TC-ADMIN-001–028 | API |
| NFR-01 Load, accessibility and responsive layout | All | `npm run test:load`, TC-A11Y-001–004, E2E-09 | Benchmark and browser |
