# Verification

The Playwright test runs against the compiled editor in a fresh profile. It edits a note, adds a PNG, reloads, inspects an earlier draft, downloads a JSON backup and imports it into a second empty profile. It checks for the restored title and attachment and watches for API requests.

Run npm test after npm run build. These checks do not certify every legacy backup, physical mobile devices or the Windows shell on other computers.
