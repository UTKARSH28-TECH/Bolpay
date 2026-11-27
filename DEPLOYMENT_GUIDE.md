# BolPay — Deployment Guide

**Status:** BolPay has run only on one Windows computer. The steps for a public server below are the intended configuration; they have **not** been carried out or tested. It has had no independent security review.

## 1. Local use (tested)

Node.js 22, MongoDB running as a replica set ([MONGODB_REPLICA_SET_SETUP.md](MONGODB_REPLICA_SET_SETUP.md)).

```powershell
Copy-Item server\.env.example server\.env
```

Set `MONGODB_URI=mongodb://127.0.0.1:27017/bolpay?replicaSet=rs0`, then in `server` and in `client` run `npm install`. Start with `START_BOLPAY.bat`.

### Local production build (installable app)

`START_BOLPAY.bat` runs the development server, which has no service worker. For the built app, keep the backend running and in `client` run:

```powershell
npm run build; npm run preview -- --strictPort
```

Open http://localhost:4173.

## 2. MongoDB

- A replica set is required: checkout, purchases, repayments and corrections use transactions. BolPay refuses these on a standalone server.
- Managed (for example Atlas): use its `mongodb+srv://` address. Create a database user with access to this database only and allow only your server's address.
- Self-hosted: enable authentication with a key file; never expose port 27017 to the internet. The local setup has **no** authentication.
- Indexes are created when the server starts. No migration is needed for this release: new fields are optional and `expenses` is a new collection.

## 3. Environment variables (`server/.env`)

| Name | Production value |
|---|---|
| `MONGODB_URI` | replica-set connection string with a password |
| `NODE_ENV` | `production` (Secure cookies; needs HTTPS) |
| `APP_ORIGIN` | the web app's exact address, e.g. `https://shop.example.com` |
| `HOST` | `127.0.0.1` when the proxy is on the same machine |
| `PORT` | 5000 |
| `TRUST_PROXY` | number of proxies in front, usually 1 |
| `SESSION_TTL_DAYS` | 1–90, default 7 |
| `BUSINESS_TIMEZONE` | `Asia/Kolkata` |

Keep `.env` out of Git (it is ignored) and readable only by the service account. BolPay needs no API keys.

## 4. Backend

In `server`: `npm ci --omit=dev`, then run `node index.js` under a process manager or service that restarts it. `GET /api/health` answers 200 when the database is connected.

## 5. Frontend

`npm ci` and `npm run build` in `client`; serve `client/dist` as static files. The web server must:

- serve the app and `/api` from **one** HTTPS address, proxying `/api` to the backend;
- answer unknown paths with `index.html`;
- send `Cache-Control: no-cache` for `index.html`, `sw.js` and the manifest; `/assets/` may be cached for a year;
- add security headers for the pages (the API sets only its own): a Content Security Policy, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Strict-Transport-Security`. A policy must allow the camera and the page's own scripts, styles, fonts and workers; test it before relying on it.

HTTPS is also what phones require for the camera, microphone and installation.

## 6. Backups and recovery

From `server`:

```powershell
node scripts/backup.js
```

writes `backups/<database>-<time>/` (documents and indexes, no extra tools). Restore into a **new, empty** database name; a database with data is refused:

```powershell
node scripts/backup.js restore ..\backups\<folder> bolpay_restored
```

Then check it and point `MONGODB_URI` at it. This round trip was tested on a test database (documents and index names identical). It reads one collection after another, so back up when the shop is not billing. For larger or hosted databases use `mongodump` or the provider's snapshots. Backups contain personal data and password hashes: encrypt them, keep them off the web server, never commit them.

## 7. Vercel (prepared, not yet confirmed on Vercel)

`vercel.json` serves `client/dist` as static files and runs the Express app as one function (`api/index.mjs` → `server/serverless.js`). The handler was tested here with a test database; the Vercel build itself has not been run by us.

1. **Database first.** Vercel cannot reach MongoDB on your computer. Create a MongoDB Atlas cluster (a replica set already), add a database user for this database only, and under Network Access allow `0.0.0.0/0` (Vercel has no fixed address, so the password is the protection: make it long and random).
2. In Vercel, import the repository with **Framework Preset: Other** (not Services) and Root Directory `./`.
3. Environment variables (Production): `MONGODB_URI` (the `mongodb+srv://` address ending in `/bolpay`). Optional: `APP_ORIGIN` (your own domain; otherwise the project's `vercel.app` production address is used), `BUSINESS_TIMEZONE`.
4. Deploy, then open `/api/health`: it should say the database is connected. Register your account.

Be aware: anyone who finds the address can create an account (their own shop; they cannot see yours). Sign-in rate limits are per function instance, so they are weaker here. Preview deployments refuse sign-in and writes. Your local data is not copied.

## 8. Before going live

- `npm test` (with `MONGODB_TEST_URI`), `npm run typecheck`, `npm run build`, `npm audit`.
- Change nothing in the database by hand: ledgers and sales are meant to be append-only.
- Sign-in rate limits are in memory: one server instance.
- Read [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) and [SECURITY.md](SECURITY.md).
