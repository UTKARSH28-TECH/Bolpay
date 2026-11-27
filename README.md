# BolPay

Voice-first sales recording for small Indian shops. **Speak. Scan. Sell. Grow.**

Working today: accounts and shop setup, product catalogue and stock, voice, barcode or typed billing from your own products in English, Hinglish and Hindi, checkout with discounts, cash, UPI, card or split payment, stock deduction and receipts, searchable past sales with reversal and refund records, customers with a credit khata, repayments and statements, suppliers, purchases that add stock and supplier payments, expenses, period analytics with an estimated profit, restock suggestions, reports with CSV and print, a rule-based shop assistant, and an installable web app, with each shop's data kept separate. What is not built or not tested: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Requirements
- Node.js 22
- MongoDB running as a replica set, needed for checkout ([MONGODB_REPLICA_SET_SETUP.md](MONGODB_REPLICA_SET_SETUP.md)), or a connection string to one such as Atlas
- Chrome or Edge with internet access for voice input; typing works everywhere

## Setup (PowerShell)
Copy `server\.env.example` to `server\.env` and set `MONGODB_URI`.

```powershell
cd server; npm install; npm start
```

In a second terminal:

```powershell
cd client; npm install; npm run dev
```

Open http://localhost:5173, choose **Create an account** and set up your shop. On Windows, `START_BOLPAY.bat` starts both and `STOP_BOLPAY.bat` closes them.

Run `npm install` again after pulling changes. Sign-in needs no extra configuration locally; see [SECURITY.md](SECURITY.md) for the environment variables. Use `localhost:5173` or `127.0.0.1:5173`: writes from other addresses are refused.

Add products under **Inventory** first, with the names you say as aliases (add Hindi spellings for Hindi mode). Voice POS bills from these products, and only within their recorded stock. For a UPI QR, add your UPI ID in **Settings**. Payments are recorded, never verified.

**Sales saved before accounts existed** are hidden until you assign them to your shop. See [DATABASE.md](DATABASE.md).

## Checks

| Where | Command | What it does |
|---|---|---|
| `client` | `npm test` | Logic and component tests |
| `client` | `npm run typecheck` | TypeScript |
| `client` | `npm run build` | Production build |
| `server` | `npm test` | API tests |

The sign-in, isolation and migration tests need a real database. Without the variable below they are **skipped**. To include them (they use throwaway databases named `bolpay_test_*`):

```powershell
$env:MONGODB_TEST_URI="mongodb://127.0.0.1:27017/bolpay_test?replicaSet=rs0"; npm test
```

## Security note
Sign-in is required and the server listens on this computer only by default. It has had no independent review; read the limitations in [SECURITY.md](SECURITY.md) before deploying.

## Documents
Start here: [USER_GUIDE.md](USER_GUIDE.md) · [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) · [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) · [FINAL_COMPLETION_REPORT.md](FINAL_COMPLETION_REPORT.md) · [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md)

[SPEC.md](SPEC.md) · [PHASE6_REPORT.md](PHASE6_REPORT.md) · [CHECKOUT_TEST.md](CHECKOUT_TEST.md) · [PHASE7_REPORT.md](PHASE7_REPORT.md) · [TRANSACTIONS_TEST.md](TRANSACTIONS_TEST.md) · [PHASE8_REPORT.md](PHASE8_REPORT.md) · [KHATA_TEST.md](KHATA_TEST.md) · [PHASE9_REPORT.md](PHASE9_REPORT.md) · [PURCHASING_TEST.md](PURCHASING_TEST.md) · [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md) · [SECURITY.md](SECURITY.md) · [API.md](API.md) · [PRODUCT_MODEL.md](PRODUCT_MODEL.md) · [VOICE_POS.md](VOICE_POS.md) · [MICROPHONE_TEST.md](MICROPHONE_TEST.md) · [BARCODE_SCANNER.md](BARCODE_SCANNER.md) · [BARCODE_TEST.md](BARCODE_TEST.md) · [INVENTORY_ARCHITECTURE.md](INVENTORY_ARCHITECTURE.md) · [DATABASE.md](DATABASE.md) · [PROJECT_AUDIT.md](PROJECT_AUDIT.md) (state before Phase 1) · [ROADMAP.md](ROADMAP.md) · [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md) · [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) · screenshots in `docs/screenshots/` (test data)
