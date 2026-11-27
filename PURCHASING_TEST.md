# BolPay — Suppliers and purchasing test sheet (manual)

**Status: none of these has been done by hand with real goods, money or a printer.** Automated and browser checks are in [PHASE9_REPORT.md](PHASE9_REPORT.md).

Set up: run `START_BOLPAY.bat`, sign in as the owner, add two or three products and note their stock.
Mark each ✔, ✘ (note what happened) or – (not available).

## A. Suppliers
| Check | Result |
|---|---|
| Add with only a name; another with phone and GSTIN | |
| Same phone twice is refused | |
| Search, edit, deactivate, reactivate | |

## B. Purchases (use a real supplier bill)
| Check | Result |
|---|---|
| Enter every line; the total matches the paper bill to the paisa | |
| A dozen or gram line gives the right stock | |
| Discount; part payment; amount left is right | |
| Stock went up; stock history shows "Purchase" | |
| Same invoice number again is refused | |
| Press Confirm twice quickly: one purchase | |
| Find it by number, invoice, supplier and date | |
| Print the summary | |

## C. Payments
| Check | Result |
|---|---|
| Pay part: payable goes down; print the confirmation | |
| More than payable is refused | |
| Pay the rest: nothing due | |

## D. Reversal
| Check | Result |
|---|---|
| Reverse a purchase: stock comes out, account adjusts | |
| After selling some of it, reversal is refused and names the product | |
| Reverse a paid purchase: supplier owes you; record the money when received | |

## E. Devices tried
| Device and browser | Date | Notes |
|---|---|---|
| Desktop Chrome | | |
| Android Chrome | | |
