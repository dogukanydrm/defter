# Verification notes

The portfolio snapshot was checked locally on Windows with Python 3.12, Node 24.22.3 and Microsoft Edge.

| Check | Result |
| --- | --- |
| TypeScript and production frontend build | Passed |
| Python tests using disposable databases | 135 passed, 2 PostgreSQL-specific tests skipped |
| Service worker precache tests | 3 passed |
| Selected Playwright scenarios | 12 passed |
| Compiled demo | Sign-in, sample data and editor rendering checked at 1392 × 890 and 390 × 844 |

The browser checks cover queue coalescing, schema upgrade, offline edits, conflict handling, lost responses, retry, interrupted pulls, malformed backups, controlled import, mobile sharing and Office fixture detection. The mobile screenshot is a browser viewport simulation. These checks do not certify a physical iPhone, notifications, Office conversion, remote deployment or a new PostgreSQL installation. The demo uses synthetic data and a temporary SQLite database.

See [setup](setup.md#checks) for the commands. The Starlette test client emits a deprecation warning about its HTTP client dependency.
