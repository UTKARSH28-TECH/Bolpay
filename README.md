# BolPay

Voice-first sales recording for small Indian shops. **Speak. Scan. Sell. Grow.**

Working today: voice or typed sales in English, Hinglish and Hindi, review and save, a dashboard, and today's analytics. Other modules are planned (see [ROADMAP.md](ROADMAP.md)).

## Requirements
- Node.js 22
- MongoDB running locally (or a connection string)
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

Open http://localhost:5173. On Windows, `start-bolpay.bat` starts both.

## Checks

| Where | Command | What it does |
|---|---|---|
| `client` | `npm test` | Logic and component tests |
| `client` | `npm run typecheck` | TypeScript |
| `client` | `npm run build` | Production build |
| `server` | `npm test` | API tests |

To include the real-database tests (they use throwaway databases named `bolpay_test_*`):

```powershell
$env:MONGODB_TEST_URI="mongodb://127.0.0.1:27017/bolpay_test"; npm test
```

## Security note
There is no login yet and the server accepts connections from your network. Run it only on a network you trust until Phase 2.

## Documents
[SPEC.md](SPEC.md) · [PROJECT_AUDIT.md](PROJECT_AUDIT.md) (state before Phase 1) · [ROADMAP.md](ROADMAP.md) · [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md) · [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) · screenshots in `docs/screenshots/` (test data)
