# BolPay — API

All paths are under `/api`. JSON in and out. Responses include `success`; failures include `error`, sometimes `code` and, for form errors, `fields`.

**Writes** (`POST`, `PUT`) must send `Content-Type: application/json`, even with an empty body `{}`.
**Sign-in** is the session cookie.

| Method and path | Needs | Purpose |
|---|---|---|
| `GET /health` | nothing | Database status |
| `POST /auth/register` | nothing | Create an account and sign in |
| `POST /auth/login` | nothing | Sign in |
| `POST /auth/logout` | nothing | Revoke the session and clear the cookie |
| `GET /auth/me` | session | Current user and shop |
| `POST /auth/password` | session | Change password |
| `GET /shop/me` | session | My shop |
| `PUT /shop/me` | session, owner | Create or replace my shop's details |
| `GET /transactions?limit=1..50` | session, shop | Latest sales of my shop |
| `POST /transactions` | session, shop | Save a confirmed sale |
| `GET /analytics/today` | session, shop | Today's figures for my shop |

No endpoint takes a shop or user id.

## Authentication

`POST /auth/register` — `{ "name", "email", "password" }` → 201
`POST /auth/login` — `{ "email", "password" }` → 200

```json
{ "success": true,
  "user": { "id": "…", "name": "…", "email": "…", "role": "owner" },
  "shop": null }
```

`GET /auth/me` returns the same shape. `POST /auth/password` — `{ "currentPassword", "newPassword" }`; a wrong current password is 400, not 401.

## Shop

`PUT /shop/me` → 201 when it creates, 200 when it updates. It **replaces** the editable details: omitted optional fields become empty.

```json
{ "name": "Sharma General Store", "category": "kirana",
  "phone": "9876543210", "email": "",
  "address": { "line1": "", "line2": "", "city": "Patna", "state": "", "pincode": "800001" },
  "language": "en", "currency": "INR", "timezone": "Asia/Kolkata" }
```

Only `name` (2–80) and `category` are required. Categories: `kirana`, `snacks_tea`, `bakery`, `pharmacy`, `stationery`, `electronics`, `clothing`, `other`. Language `en` or `hi`; currency `INR`.

## Transactions and analytics

Request and response shapes are unchanged from Phase 1. Changes: a session is required, results cover only your shop, the time zone comes from the shop, and saved records carry `shopId`.

## Status codes

| Code | Meaning |
|---|---|
| 400 | Invalid input |
| 401 `UNAUTHENTICATED` | No valid session (also: wrong email or password at sign-in) |
| 403 `SHOP_REQUIRED` / `BAD_ORIGIN` | Onboarding unfinished / request from a disallowed site. Also: staff changing the shop |
| 404 | Unknown path, or `SHOP_REQUIRED` on `GET /shop/me` |
| 409 | Email already used, or shop already set up |
| 413 / 415 | Body too large / not JSON |
| 429 `RATE_LIMITED` | Too many attempts |
| 503 | Database unavailable |
