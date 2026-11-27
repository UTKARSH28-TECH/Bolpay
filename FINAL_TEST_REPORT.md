# BolPay — Final Test Report

Run on 27 November 2026 (project date), Windows 11, Node 22, MongoDB replica set, throwaway `bolpay_test_*` databases.

## Results

| Check | Result |
|---|---|
| Server tests (`npm test`, with `MONGODB_TEST_URI`) | 223 passed, 0 failed, 0 skipped |
| Client logic tests (`node --test`) | 93 passed |
| Client component tests (Vitest, jsdom) | 203 passed |
| Component tests repeated 5 more times | 203 passed each time |
| `npm run typecheck` | passed |
| `npm run build` | passed |
| Lint | no lint script exists; not run |
| `npm audit` (client and server) | 0 vulnerabilities |

Total automated tests: **519**.

## The 27 workflows

| Workflow | Automated coverage |
|---|---|
| Registration, login | `auth.test.js`, `auth.test.tsx` |
| Shop isolation | `auth`, `inventory`, `sales`, `khata`, `purchasing`, `business` tests |
| Product create and edit, stock adjustment | `inventory` tests (server and client) |
| Voice POS | `voice.test.tsx`, `app.test.tsx`, NLP logic tests; speech API stubbed |
| Barcode lookup and scanning | `barcode.test.js`, `scan`, `camera`, `decoder` tests; camera stubbed |
| Cart, checkout, stock deduction, payments, split | `checkout.test.js`, `checkout.test.tsx` |
| History, reversal, stock restoration | `recall.test.js`, `transactions.test.tsx` |
| Customers, khata, repayments | `khata` tests |
| Suppliers, purchases, receiving, supplier payments | `purchasing` tests |
| Account corrections and supplier statements | `business` tests (new) |
| Expenses | `business` tests (new) |
| Analytics, reports | `analytics.test.js`, `business` tests |
| Ask BolPay | `business` tests |
| PWA | offline notice in `business.test.tsx`; the worker itself checked by hand (below) |

## Checked by hand in a browser (seeded test data, production build)

- Analytics, Ask BolPay, expenses, reports and supplier statement at desktop and 375 px widths; thirteen screens had no sideways page scroll or error panel at 375 px.
- Headless Edge: service worker activated; 9 files cached and none from `/api`; no installability or manifest errors; offline reload showed "Cannot reach the BolPay server"; offline API call failed rather than being answered from cache.
- Print emulation of a report: menus hidden.
- Backup, restore into a new database and comparison: documents and index names identical; restore into a non-empty database refused.

Found and fixed in this pass: large figures wrapping mid-number; negative amounts shown as `₹-42.50`; report and statement cells breaking inside numbers on phones.

These browser checks are not part of `npm test`.

## Intermittent failures

The sign-out failure seen in earlier phases was traced to the menu closing itself on first mount and fixed before this release. No intermittent failure occurred in six runs of the component tests here. That is evidence, not proof.

## Real database

`node scripts/replica-set.js verify` against the earlier backup: VERIFIED. The 13 sales without a shop are unchanged.

## Not tested

Microphone and real speech, camera, physical barcode scanner, printer, real mobile device and installation on one, real payments, screen reader, load or performance, public deployment, independent security testing.
