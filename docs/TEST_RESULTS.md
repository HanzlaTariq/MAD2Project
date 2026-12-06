# Verification results

SQLite server version. Test date: 4 December 2026, Linux x64 workspace, Node 22.23.5.

## Completed checks

| Check | Result | Evidence |
|---|---|---|
| Server TypeScript build (`tsc`, strict) | PASS | `npm --prefix server run build` |
| React TypeScript and Vite production build | PASS | `npm --prefix customer_web run build` |
| Lifecycle/domain/schema tests | 22 PASS | `server/test/domain.test.ts` (unchanged rules) |
| API integration tests on a temporary SQLite database | 4 PASS | `server/test/integration.test.ts` |
| Demo seed against a running server | PASS, 8 repairs | `npm run seed` |
| Server serves customer site, `/reset-password`, security headers, `/healthz` | PASS | manual request check |
| `npm audit` (server, customer_web, root) | 0 vulnerabilities | |

Integration coverage: registration/login/wrong password/unknown e-mail, duplicate e-mail, reset link single use and session revocation, shop onboarding, concurrent identical intake requests creating one ticket, changed-body replay rejection, cross-shop read/mutation/photo denial, verifier stored only as a hash, contact cases A/B/C, family and customer link scopes, revocation and expiry, exact-version quote approval and retries, wrong collection proof audit and lock counter, idempotent handover and payments, ticket terms snapshot, search/history/paging, photo sanitising (JPEG output), conflicting and non-image uploads, incomplete-upload rejection, abandoned-upload cleanup, account deletion (password required, immediate lockout, purge date not delayed by retries, full purge), daily backup file, method/content-type/JSON/size limits and login rate limiting.

## Not verified here

- **Flutter app:** no Flutter/Dart SDK was available in this workspace. The Flutter changes (login/session via the new server, secure token storage, deletion with password, config) were written carefully but are **not compiled or run**. Run `flutter pub get`, `flutter analyze` and `flutter test` first.
- **Browser UI check (`npm run test:ui`):** needs a Chromium download that was blocked here. Not run against the new server; the screenshots in `docs/screenshots` and `docs/sample-final-receipt.pdf` are from the earlier Firebase build and the customer page itself is unchanged.
- Android device testing, release signing, HTTPS deployment, real password-reset flow in the app, and load/scale behaviour remain to be done by the owner.
