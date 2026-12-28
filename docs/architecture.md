# Storage and boundaries

The Windows shell maps a virtual host to the bundled ui folder. The app starts no HTTP listener. The editor writes to IndexedDB under %LOCALAPPDATA%\DefterDesktop\Profile. All copies of this desktop edition under one Windows user share the same profile. Protect that account and keep independent backups. The app does not encrypt the profile or exports.

A note edit stores the previous text and formatting in the same transaction. Up to 30 previous revisions are retained per note. Deleted attachments are not archived with the old text. Permanently deleting a note removes its saved revisions. JSON imports copy content and remap identifiers. The importer checks the archive checksum and validates attachment data.

Task dates are shown in the notebook. There are no server notifications, external Office conversion or automatic transfers between devices. Open Office documents in a compatible desktop app. Save a JSON backup before replacing the app or clearing its profile.
