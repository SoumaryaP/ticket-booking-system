# Test report

Executed on 12 December 2026 using Windows, Node.js 22.15.1, file-backed SQLite, and headless Google Chrome.

| Check                      | Result                                                              |
| -------------------------- | ------------------------------------------------------------------- |
| API integration tests      | 11 passed, 0 failed                                                 |
| Browser workflows          | 2 passed, 0 failed                                                  |
| Vite production build      | Passed                                                              |
| Browser console exceptions | None in the regular-user workflow                                   |
| Mobile horizontal overflow | None at 390px viewport width                                        |
| Visual inspection          | Desktop discovery, mobile discovery, and admin screenshots reviewed |

## Coverage

The raw Node coverage output is in `api-test-results.txt`. Coverage applies to files imported by the API test suite, not the whole application; frontend behavior is exercised by the browser workflows. Line coverage on compact statements can overstate coverage; branch coverage is the more useful measure. The server bootstrap and seed CLI are exercised by the browser setup, not included in the API coverage report.

## API cases

1. Registration validation, duplicate email, password hashing, login failure/success, token enforcement, and preventing role escalation.
2. Passwords containing surrounding spaces work identically at registration and login (observed red, then fixed).
3. Admin-only event changes and unique event codes on creation/update.
4. Combined name, venue, category, date, and price searches; past events omitted.
5. Zero, negative, fractional, string, null, and excessive ticket quantities leave inventory unchanged.
6. Booking price snapshots, ownership filtering, timestamps, and persistence after database reopening.
7. Competing booking requests cannot oversell the last seat.
8. Cancellation ownership, seat restoration, and rejection of repeated cancellation.
9. Past events reject booking and cancellation.
10. Admin-only positive seat additions, missing events, and prevention of deleting booking history.
11. Missing request bodies receive validation errors rather than unexpected server errors (observed red, then fixed).

## Browser cases

- Register a real user, browse seeded events, check sold-out button, filter by category/name, book two tickets, inspect history, cancel, verify mobile layout, and reload an authenticated session.
- Sign in as admin, create an event, edit its name, add seats, and delete the unbooked event.

The browser runner uses an isolated file-backed database and test admin credentials. Screenshot files are in `screenshots/`.

## Limits

No external payment/email integration, deployed load testing, multi-host database testing, or exhaustive accessibility audit was performed. Concurrent request tests verify database inventory behavior; they are not a throughput benchmark.
