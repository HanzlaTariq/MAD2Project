# RepairProof setup (Roman Urdu)

Ab Firebase ya Blaze plan ki zaroorat nahi. Poora backend ek Node server hai jo SQLite file me data rakhta hai.

## 1. Zaroori software
- Node **22 ya naya** (`node -v` se check karo)
- Flutter 3.47.6 + Android Studio (sirf phone app ke liye)

## 2. Server chalana (apne computer par)
Project folder me PowerShell kholo:

```powershell
npm --prefix customer_web ci
npm --prefix customer_web run build
npm --prefix server ci
npm --prefix server run build
$env:DEV_CORS='true'
npm run server
```

Server `http://127.0.0.1:8787` par chalega. Browser me kholo to customer website dikhegi. Terminal band mat karo.

Data kahan hai: `server/data/` folder me
- `repairproof.db` (saare records aur accounts)
- `photos/` (device ki photos, private)
- `jwt.secret` (login ki chaabi, kisi ko mat do)
- `backups/` (har 24 ghante me automatic backup, aakhri 14 din)

## 3. Demo data
Dusre terminal me: `npm run seed` (8 jaali repairs). Login: `demo@repairproof.test` / `DemoRepair#2026`.

## 4. App chalana
```powershell
cd shopkeeper_app
flutter pub get
flutter run -d chrome --web-port 5200 --dart-define-from-file=config/emulator.web.json
```
Android emulator ke liye `config/emulator.android.json` use karo (emulator me `10.0.2.2` computer ko point karta hai).

**Asli phone par test:** phone aur computer same Wi-Fi par hon. `config/emulator.android.json` ki copy banao aur `10.0.2.2` ki jagah computer ka local IP likho (jaise `192.168.1.5`), `API_BASE` aur `TRACKING_BASE` dono me: `"API_BASE":"http://192.168.1.5:8787/api"`. Server ko `HOST=0.0.0.0` par chalne do (default yehi hai) aur Windows firewall me port 8787 allow karo.

## 5. Password reset
Email service built-in nahi hai. Owner reset maange to server ke terminal me link print hota hai, ya khud banao:

```powershell
npm --prefix server run reset-link -- owner@example.com
```
Link owner ko do. Wo 1 ghante tak chalta hai.

## 6. Asli (production) deployment
1. Ek chhota VPS lo (ya ghar ka PC jo hamesha on rahe). Node 22 install karo.
2. Code copy karo, upar wale build commands chalao, phir `PORT=8787 PUBLIC_URL=https://apka-domain.com TRUST_PROXY=1 node server/lib/index.js` (pm2 ya systemd se hamesha chalta rakho). `DEV_CORS` **mat** lagao.
3. Caddy ya nginx se HTTPS lagao aur `localhost:8787` par proxy karo. Phone app ke liye HTTPS lazmi hai.
4. `shopkeeper_app/config/production.json` banao (`production.example.json` se): `API_BASE` = `https://apka-domain.com/api`, `TRACKING_BASE` = `https://apka-domain.com`.
5. **Backup:** `server/data` ko roz kisi dusri jagah copy karo (`backups/` aur `photos/` dono). Sirf usi VPS par rakhna kaafi nahi.
6. `scripts/build-release.ps1` se AAB banao. Play Store ke steps `docs/PLAY_STORE_RELEASE.md` me hain.

## Environment variables (server)
| Naam | Matlab |
|---|---|
| `PORT` | default 8787 |
| `DATA_DIR` | data folder, default `./data` |
| `PUBLIC_URL` | reset link ka base, jaise `https://apka-domain.com` |
| `TRUST_PROXY` | nginx/Caddy ke peeche `1` rakho, taake rate limit asli IP par lage |
| `WEB_ORIGINS` | agar website kisi aur domain par ho to comma-separated list |
| `JWT_SECRET` | optional, kam az kam 32 characters; warna file me khud ban jata hai |
| `DEV_CORS` | `true` sirf local testing me |

## Test
`npm test` (26 tests). Ye temporary database par chalte hain, asli data ko nahi chhoote.
