# RepairProof

Digital Repair Handover, Status Tracking and Warranty Management.

A Flutter shopkeeper app, a React customer tracking website and a small **Node + SQLite server**. No Firebase, no Google Cloud account and no paid plan is needed. The server is one process; its data lives in one folder (`server/data`).

## Run it on your computer (Windows / Linux / Mac)

Needs Node **22+**. Flutter stable 3.47.6 and Android Studio only for the phone app.

```powershell
npm --prefix customer_web ci
npm --prefix customer_web run build
npm --prefix server ci
npm --prefix server run build
$env:DEV_CORS='true'          # only for local web testing
npm run server                # http://127.0.0.1:8787
```

Open `http://127.0.0.1:8787` for the customer site. In a second terminal:

```powershell
npm run seed                  # 8 fictitious demo repairs (demo@repairproof.test / DemoRepair#2026)
cd shopkeeper_app
flutter pub get
flutter run -d chrome --web-port 5200 --dart-define-from-file=config/emulator.web.json
# or Android emulator:
flutter run --dart-define-from-file=config/emulator.android.json
```

`scripts/start-local.ps1` does the install/build/start steps in one go. Read `SETUP_ROMAN_URDU.md` for the full guide, phone testing and putting it on a server.

## Commands

| From project root | Purpose |
|---|---|
| `npm run build` | Compile the server and build the customer website |
| `npm test` | 26 automated tests: lifecycle rules plus a full API suite on a temporary SQLite database |
| `npm run server` | Start the server (port 8787, override with `PORT`) |
| `npm run seed` | Fictitious demo data into a **local** server only |
| `npm --prefix server run reset-link -- owner@example.com` | Create a password-reset link for a shop owner |
| `npm --prefix server run backup` | Write a consistent backup of the database to `server/data/backups` |
| `powershell -File scripts/check-android.ps1` | Flutter checks and local debug APK |
| `powershell -File scripts/build-release.ps1` | Build the production AAB after configuration (never uploads) |

## Project layout

- `shopkeeper_app/`: Flutter, GetX, Material 3, PDF printing, QR/manual sharing.
- `customer_web/`: React/TypeScript/Vite customer view, privacy, account-deletion and password-reset pages.
- `server/src/domain.ts`: lifecycle and quotation/collection rules (unchanged).
- `server/src/schemas.ts`: strict input validation.
- `server/src/store.ts`: SQLite transactions, scopes, idempotency, photos on disk, search, maintenance, backups.
- `server/src/auth.ts`: e-mail/password accounts (scrypt), signed 30-day sessions, password reset.
- `server/src/app.ts`: HTTP API, rate limits, security headers, serves the customer website.
- `docs/`: architecture, security, release guidance. `docs/MIGRATION_SQLITE.md` explains what changed from the Firebase version.

## Before customers use it

You need a computer/VPS that stays on, HTTPS in front of the server (Caddy or nginx), regular copies of `server/data` off that machine, a real-phone test, a signing key and the Play Console steps in `docs/PLAY_STORE_RELEASE.md`. This is still an MVP: get an independent security review before a public launch.

Student documentation: **Hanzla Tariq · COSC231103001 · COSC-7B · Mobile Application Development**. These details are confined to project documentation.
