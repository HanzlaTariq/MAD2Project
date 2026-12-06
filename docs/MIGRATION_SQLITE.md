# Firebase to SQLite migration

| Before | Now |
|---|---|
| Firebase Auth | `server/src/auth.ts`: e-mail + password (scrypt), HS256 session tokens valid 30 days, revoked when the password is reset or on `/auth/logout-all`. Flutter keeps the token in secure storage. |
| Firestore | SQLite (`better-sqlite3`, WAL). Tickets are stored as JSON documents with indexed `uid`, `created_at`, `status` and a lower-case `search` column. All business rules (`domain.ts`) and all request/response shapes are unchanged. |
| Firestore transactions | `db.transaction()`; commands, tickets, counters and uploads commit together or not at all. |
| Cloud Storage | `DATA_DIR/photos/shops/{uid}/intakes/...`, never served directly; only the owner-authenticated `photo` endpoint reads them. |
| Cloud Functions + Hosting | One Express process serving `/api/*` and the built customer website, with the same security headers. |
| `dailyMaintenance` | Runs 30 s after start and then every 24 h in the server process. Also writes a backup. |
| Firestore/Storage rules | Not needed: nothing is reachable except through the API. |
| Recent-login check for deletion | `deleteAccount` now requires the account password in the request. |
| Password-reset e-mail | No e-mail service. Link is logged by the server and available through `npm run reset-link`. |

## Known limits
- One server, one SQLite file: fine for a small shop MVP, not for horizontal scaling. Keep it on a persistent disk, back it up off the machine.
- No e-mail sending (password reset is administrator-assisted).
- The customer `/track` link and all owner calls are served from the same host; use HTTPS in production.
- The search/dashboard keep the original 10,000-records-per-shop cap.
