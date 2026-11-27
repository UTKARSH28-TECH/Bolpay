# BolPay — Security

State at the final release. This is a college project that has not had an independent security review. Do not expose it to the public internet as it stands.

## In place

Most of these have automated tests in `server/test`; the network binding and Git exclusions were checked by hand, and the body limit is not tested.

| Area | Measure |
|---|---|
| Passwords | Salted scrypt; never stored or returned in plain text |
| Sessions | Random token, hashed at rest; `HttpOnly`, `SameSite=Lax`, `Secure` in production; server-side revocation and expiry |
| Access | All shop, transaction and analytics endpoints require a valid session on the server |
| Shop isolation | Every transaction read and write is forced to the signed-in user's shop; request bodies and query strings cannot override it |
| Roles | Only an owner can change the shop profile, products and stock; purchase costs are sent to owners only |
| Inventory | Every product and stock query is limited to the shop; stock history has no edit or delete API |
| Sales | Prices, totals and unit rules come from the shop's products on the server; a per-shop idempotency key prevents duplicate saves |
| CSRF | `SameSite=Lax`; unlisted `Origin` and cross-site `Sec-Fetch-Site` rejected; state-changing requests must be `application/json` |
| CORS | Headers sent only to listed web app origins |
| Brute force | 10 failed sign-ins per address and email, 50 per address, 10 registrations per address, each per 15 minutes |
| Input | Type-checked and length-limited; only known fields are accepted; 100 kB body limit |
| Errors | One message for any failed sign-in; no stack traces or database messages sent to clients |
| Headers | `nosniff`, `X-Frame-Options: DENY`, restrictive CSP and `no-store` on API responses; `X-Powered-By` removed |
| Business data | Expenses, insights, reports, the assistant and balance corrections are owner only and limited to the shop |
| Assistant | Rule-based; a question only selects one of fixed calculations. No AI service, no generated queries or code |
| Offline cache | The service worker stores app files only, never `/api` answers |
| Exports | CSV cells that start like a formula are written as text |
| Network | Server listens on `127.0.0.1` unless `HOST` says otherwise |
| Secrets | `.env` and migration backups are ignored by Git; no default accounts or passwords |

## Known limitations

**Accounts**
- No password reset. A forgotten password currently needs a developer to fix the database.
- No email verification, so anyone can register any address.
- Registration says when an email is already used (needed without email verification).
- No two-factor sign-in, breached-password check, sign-in history or list of active devices.
- No idle timeout; a session lasts its full lifetime unless signed out.

**Rate limiting**
- Counters are in memory: reset on restart and not shared between servers.
- An attacker using many addresses is not limited per account.
- Behind a proxy, set `TRUST_PROXY` correctly or all visitors share one address.

**Requests**
- The CSRF check allows requests with no `Origin` header. Browsers always send it on cross-site writes; other tools have no one else's cookie to abuse.

**Data**
- Matching runs in the browser: the server controls price, units and ownership, but not which product the shopkeeper chose.
- Camera frames are decoded in the browser and are not uploaded or stored.
- Supplier and purchase routes are owner only. Supplier details and GSTINs are stored unencrypted.
- Customer names, phone numbers and addresses are personal data, stored unencrypted in the local database and its backups. Any staff member of the shop can read them.
- Only the owner can deactivate a customer or return money to one. Staff can give credit without a limit.
- Only the owner can reverse a sale or record a refund; staff can search and read all of the shop's sales.
- Payments and refunds are whatever the shopkeeper enters; nothing is checked with a bank. Staff can give discounts without a limit.
- A UPI ID is checked for shape only. Only the owner can change it.
- MongoDB listens on this computer only and has no authentication; add both authentication and a key file before exposing it.
- Anyone signed in to a shop can record sales; only the owner can reverse them.
- Product writes and stock adjustments are not rate limited.
- Duplicate protection covers retries of one bill; re-entering a bill after a page reload creates a new sale.
- The words spoken for a bill are stored with the sale (up to 500 characters). Browser speech recognition sends audio to the browser vendor's service.
- Transactions saved before accounts existed have no shop and are invisible until assigned ([DATABASE.md](DATABASE.md)).

**Deployment**
- HTTPS is not provided by the app; production needs a TLS proxy.
- The API sets its own headers, but the web app's hosting must add its own Content Security Policy.

## Environment variables (`server/.env`)

| Name | Default | Meaning |
|---|---|---|
| `MONGODB_URI` | none, required | Database connection string |
| `PORT` | 5000 | API port. The Vite proxy expects 5000 |
| `HOST` | `127.0.0.1` | Listening address |
| `APP_ORIGIN` | localhost 5173 and 4173 | Allowed web app origins, comma-separated. Required in production |
| `NODE_ENV` | | `production` turns on `Secure` cookies |
| `SESSION_TTL_DAYS` | 7 | 1–90 |
| `TRUST_PROXY` | 0 | Number of reverse proxies |
| `BUSINESS_TIMEZONE` | `Asia/Kolkata` | Used when a shop has no time zone |

No signing secret is needed.

## Production checklist
Set `NODE_ENV=production` and `APP_ORIGIN`; serve the app and `/api` from one HTTPS address; set `TRUST_PROXY`; use a database account with a password; back up the database (`node scripts/backup.js`, kept private); run `npm audit`. Steps: [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
