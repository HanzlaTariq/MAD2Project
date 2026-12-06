# Security and privacy design

Every owner API command verifies a signed session token (HS256, 30 days, revoked on password reset) against the user table and derives its own shop UID. Passwords are stored as salted scrypt hashes. Strict schemas reject injected owner IDs, totals, statuses and unknown keys. Nothing but the API can reach the database or the private photo folder, so sanitized condition images are returned only through authenticated own-ticket endpoints. Every query is scoped by the shop UID.

Tracking tokens are 256 random bits; only SHA-256 verifiers are stored. Collection credentials are separate, high-entropy codes with independent verifiers. Tokens never appear in HTTP request paths, analytics or QR services. React uses no persistent token storage. Private API responses use `Cache-Control: private, no-store`, `Pragma: no-cache`, `Referrer-Policy: no-referrer` and `nosniff`. Hosting adds CSP and anti-framing headers. An owner can revoke/reissue either scope. The backend always returns a scope-specific allowlist, not hidden CSS fields.

Rate limits: 180 requests/IP/minute, 120/owner/minute, 60 valid-format tracking requests/token/minute, 10 decisions/token/minute. Collection additionally locks for 15 minutes after each fifth failed code match and records failures. CORS is not authorization. IP bucket correctness should be checked behind the exact production proxy; the application uses the runtime request IP, not a caller-supplied forwarded value. Account creation/password endpoints use Firebase Auth controls and require deployment monitoring.

Code does not log bodies, access credentials, collection secrets, customer names or photos. Unexpected errors log the error class only. Password-reset links are printed in the server log by design (there is no e-mail service): protect server logs and never run demo seeds in production.

## Retention and deletion

Active shop records persist until account deletion in this MVP. Expired links and limiter buckets are cleaned by daily maintenance; abandoned photo uploads after 24 hours. Deletion requires the account password, in the app or on the website page. Immediate shop lockout prevents API access; the scheduled job erases photo files, access records, shop records and the user account after seven days, normally by day eight. Separately exported receipts and copies of `server/data/backups` that you keep elsewhere are not erased automatically. Publish a deployment-specific policy that explains those honestly.

## Remaining deployment work

This is not a claim of comprehensive security. Before public rollout: put the server behind HTTPS, restrict file permissions on `server/data` (it holds `jwt.secret`), set `TRUST_PROXY` correctly, monitor maintenance failures, copy backups off the machine, and perform an independent security review and load testing. No production secrets are in the package.

## Credential configuration

`JWT_SECRET` (or the generated `server/data/jwt.secret`) signs every login: keep it private and out of Git and ZIPs. The mobile app contains no server secrets. Upload signing keys and passwords belong to the owner and must stay outside the ZIP and Git. No signing key is supplied.

## Reporting

Set a real publisher support address in `VITE_SUPPORT_EMAIL` and the Play listing before release. The source package does not invent a support contact.
