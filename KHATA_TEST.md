# BolPay — Customers and Khata test sheet (manual)

**Status: none of these has been done by hand with real money or a printer.** Automated and browser checks are in [PHASE8_REPORT.md](PHASE8_REPORT.md).

Set up: run `START_BOLPAY.bat`, add a product priced ₹100 with plenty of stock.
Mark each ✔, ✘ (note what happened) or – (not available).

## A. Customers
| Check | Result |
|---|---|
| Add a customer with only a name; another with phone and address | |
| Same phone twice is refused and names the other customer | |
| Search by part of a name and by phone | |
| Edit; deactivate; the history is still there; reactivate | |

## B. Credit sales
| Check | Result |
|---|---|
| Ordinary cash sale without a customer works as before | |
| Khata without a customer is blocked | |
| Sell ₹1,000: cash ₹300, UPI ₹200, Khata ₹500: customer owes ₹500 | |
| Add a new customer from the billing screen | |
| Ledger shows the credit sale with its bill number | |

## C. Repayments
| Check | Result |
|---|---|
| Record ₹200: owes ₹300; print the confirmation | |
| More than ₹300 is refused | |
| Pay the rest: nothing due | |
| Double-press Record payment: one entry | |

## D. Reversal (note the numbers each time)
| Check | Result |
|---|---|
| Reverse an unpaid credit sale: balance returns, entry "Sale reversed" | |
| Part-paid sale, some repaid, then reversed: advance shown | |
| Refund the cash part on the sale; the Khata part cannot be refunded there | |
| Return money on the customer: balance becomes nothing due | |

## E. Statement
| Check | Result |
|---|---|
| Whole account, then a date range: previous and closing balance add up | |
| Print; save as PDF | |
| CSV opens correctly in Excel, Hindi names readable | |
| Compare the balance with your own addition on paper | |

## F. Devices tried
| Device and browser | Date | Notes |
|---|---|---|
| Desktop Chrome | | |
| Android Chrome | | |
