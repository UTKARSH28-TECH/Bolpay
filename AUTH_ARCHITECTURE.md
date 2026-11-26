# BolPay — Authentication Architecture (Phase 2)

Related: [SECURITY.md](SECURITY.md), [API.md](API.md), [DATABASE.md](DATABASE.md)

## Choice: server-side sessions in a cookie

After sign-in the server creates a random 32-byte token, sends it in an `HttpOnly` cookie, and stores only its SHA-256 hash in the `sessions` collection.

The original spec named JWT. Sessions were chosen instead:

| | Server-side session (chosen) | JWT |
|---|---|---|
| Logout | Real: the record is deleted | Token stays valid until expiry unless a denylist is kept |
| Disable a user, change password | Takes effect on the next request | Needs the same denylist |
| Secrets to manage | None | A signing key |
| Cost | One database lookup per request | No lookup |

For one web app and one database, the lookup is cheap and revocation matters more. A future mobile app or separate service could add token authentication alongside this.

## Session lifecycle

1. **Register or sign in:** any session named by the incoming cookie is revoked, and a new token is issued (prevents session fixation).
2. **Each request:** `authenticate` finds the session by hash, checks expiry, loads the user (must be `active`) and shop, and sets `req.auth`. Role and shop always come from the database.
3. **Expiry:** fixed lifetime, 7 days by default (`SESSION_TTL_DAYS`). Not extended by use. MongoDB removes expired records.
4. **Sign out:** the session record is deleted and the cookie cleared.
5. **Password change:** all of the user's sessions are deleted and one new session is issued to the current browser.

## Cookie

| Attribute | Development | Production (`NODE_ENV=production`) |
|---|---|---|
| Name | `bp_session` | `__Host-bp_session` |
| `HttpOnly` | yes | yes |
| `SameSite` | `Lax` | `Lax` |
| `Secure` | no (plain HTTP on localhost) | yes (HTTPS required) |
| `Path` | `/` | `/` |
| Lifetime | 7 days | 7 days |

Nothing is stored in `localStorage` or `sessionStorage`, and scripts cannot read the cookie.

## Passwords

scrypt (Node standard library) with N=2^15, r=8, p=3, a 16-byte random salt per user and a 64-byte key, stored as `scrypt$N$r$p$salt$hash`. 8–128 characters, and not equal to the email. The hash is excluded from queries unless explicitly requested and never appears in a response.

## Users, shops and roles

- Registration creates a user (role `owner`) with no shop.
- Onboarding calls `PUT /api/shop/me`, which creates the shop and links it to the user.
- A user has one shop (`users.shopId`). Without a shop, data endpoints return 403 `SHOP_REQUIRED`.
- `owner`: everything, including the shop profile. `staff`: record and view sales; cannot change the shop. There is no way to create staff yet.
- **Multiple shops later:** `shops.ownerId` already allows many shops per owner. Add a membership collection and treat `users.shopId` as the currently selected shop.

## Server layout

| File | Role |
|---|---|
| `config/security.js` | Settings from the environment |
| `routes/auth.js`, `routes/shop.js` | Endpoints |
| `middleware/authenticate.js` | `authenticate`, `requireShop` |
| `middleware/browserSecurity.js` | Security headers, CORS, CSRF guard |
| `middleware/rateLimits.js` | Limits on sign-in, registration, password change |
| `services/password.js`, `session.js` | Hashing, tokens, cookies |
| `services/shopScope.js` | Forces every transaction query to one shop |

`createApp` throws if it is given neither the account models nor an authentication middleware, so data routes cannot be mounted unprotected.

## Frontend

`AuthProvider` asks `GET /api/auth/me` on load and holds one of: loading, unavailable, anonymous, authenticated. Route guards in `features/auth/guards.tsx` redirect accordingly. These guards are for convenience; the API enforces the rules itself.

- `api/apiFetch.js` reports any 401 so the app returns to sign-in with an "ended session" message.
- After an expired session you return to the page you were on; after signing out you start at the Dashboard.
- The sale in progress is held per user and discarded on sign-out or expiry.
- If sign-out cannot reach the server, the app stays signed in and says so, because the cookie is still valid.
