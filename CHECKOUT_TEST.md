# BolPay — Checkout test sheet (manual)

**Status: none of these has been done with real money, a real UPI app or a printer.** Automated and browser checks are listed in [PHASE6_REPORT.md](PHASE6_REPORT.md).

Set up: run `START_BOLPAY.bat`, sign in, add three products with stock (one loose, sold per kg; one with stock 1).
Mark each ✔, ✘ (note what happened) or – (not available).

## A. Selling
| Check | Result |
|---|---|
| Voice or typed bill, cash, Confirm & Save Sale: sale number shown | |
| Inventory shows less stock; stock history shows "Sale" | |
| Discount in ₹, then in %: amount to pay is right | |
| Card with a slip number | |
| Split between cash, UPI and card; wrong total is refused | |
| Scan a product, add one by voice, sell both together | |
| Press Confirm twice quickly: one sale on the Dashboard | |

## B. Stock
| Check | Result |
|---|---|
| Sell 2 of the product with stock 1: blocked, product named | |
| "Correct the stock", add stock, return and sell | |
| Open two windows, sell the last item in both: the second is refused | |
| Stop the backend, press Confirm, restart, press again: one sale | |

## C. UPI (use a small real amount to your own account)
| Check | Result |
|---|---|
| Enter your UPI ID in Settings | |
| Choose UPI: QR appears | |
| A UPI app reads it and shows the right name, ID and amount | |
| Money arrives; only then tick "I have received" | |
| Change the bill after ticking: tick is cleared | |
| Remove the UPI ID: no QR, a link to Settings instead | |

## D. Customer screen
| Check | Result |
|---|---|
| "Open customer screen", move the window to a second monitor | |
| Items, discount and total follow the bill | |
| UPI QR scans from that screen | |
| After saving it says the payment was recorded | |

## E. Receipt
| Check | Result |
|---|---|
| "View receipt": shop details, number, items, discount, total, payments | |
| Print to PDF and to your printer: nothing cut off, no buttons | |
| Reopen it from the Dashboard | |

## F. Devices
| Device and browser | Date | Notes |
|---|---|---|
| Desktop Chrome | | |
| Android Chrome | | |
