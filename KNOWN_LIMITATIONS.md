# BolPay — Known Limitations

As of 27 November 2026.

## Never tested on real hardware or services
- Microphone and real speech recognition ([MICROPHONE_TEST.md](MICROPHONE_TEST.md)).
- Phone or webcam camera scanning, physical barcode scanners ([BARCODE_TEST.md](BARCODE_TEST.md)).
- Receipt, statement and report printing on a printer (print layout checked on screen only).
- Real phones: installing the app, touch use, and the on-screen keyboard (only a 375 px wide emulation).
- Any real UPI, card or bank payment.
- A public deployment (Vercel settings are prepared but unconfirmed).
- Hand testing by a shopkeeper.

## Payments and money
- Payments, repayments, supplier payments and refunds are whatever is typed. Nothing is verified.
- No GST or tax calculation. A GSTIN is stored for reference only.
- No partial return of a sale or purchase.
- No cash drawer, day closing or bank reconciliation.

## Profit and analytics
- Profit is an estimate. Sales saved before this release carry no cost, so the product's current cost is used; lines with no cost are left out.
- Purchases do not update product cost prices, and cost is not averaged across batches.
- Refunds recorded without reversing a sale do not reduce sales figures.
- Turnover is cost sold in the period divided by today's stock value: a rough indication.
- Restock suggestions use a plain 30-day average; seasons and festivals are ignored.
- Figures are calculated on request from all records of the period (at most 366 days). Large shops would need stored summaries.
- Reports stop at 5,000 rows and statements at 2,000 entries.

## Ask BolPay
- Rule-based, not an AI model: it recognises a fixed set of topics by keywords in English, Hinglish and some Hindi. It can misread a question or not understand it.
- No follow-up questions, no product or customer specific questions, and the conversation is not saved.

## Offline and PWA
- **No offline billing.** Only the app's own files are cached; every figure and every save needs the server.
- The offline notice follows the browser's network state, which does not prove the server is reachable.
- The development server (`START_BOLPAY.bat`) does not register the service worker.
- The built-in test browser could not register it; it was checked in headless Edge.

## Accounts and security
- No password reset, email verification or two-factor sign-in.
- No screen to add or remove staff.
- The local MongoDB has no authentication; anyone using the computer can read the data.
- Personal data is stored unencrypted, including in backups.
- Rate limits are per server process and cover sign-in, registration, password change and the assistant only.
- No independent security review. See [SECURITY.md](SECURITY.md).

## Data
- 13 sales saved before accounts existed have no shop and are shown to nobody (left untouched on purpose; [DATABASE.md](DATABASE.md)).
- Everything in a bill is lost on a page reload before saving.
- One shop per account.

## Language and interface
- The screens are in English; only speech input supports Hindi and Hinglish.
- Light theme only. Accessibility has not been audited with a screen reader.
